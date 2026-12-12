# 04 · TRD: technical requirements for R1 and R2

Status: **Draft for review** · Input: [02-prd.md](02-prd.md), [03-ux-spec.md](03-ux-spec.md) · Detail level: R1 and R2 full, R3 outline

## 1. Starting point

| Layer | Today | Constraint it puts on new work |
|---|---|---|
| Mobile | Expo SDK 58, RN 0.88, Expo Router, TypeScript strict, feature modules with Clean Architecture (ESLint-enforced), TanStack Query + Zustand, AsyncStorage, expo-speech | New features are new feature modules or new ports and adapters; domain and application stay framework-free |
| Backend | FastAPI, one WebSocket `/v1/chat`, REST `/v1/characters`, stateless, no database, Anthropic SDK with an injectable client, mock provider for demos | Statelessness is a selling point; new state goes to managed stores, not process memory |
| Model | Chat model `claude-opus-5-5` (configurable), streaming, history window of 30 messages sent by the client | Model cost and latency are the main budgets |
| Quality | Jest + pytest, coverage gates in CI, typed wire protocol on both ends | Every TR below has a test strategy |

## 2. Technology decisions

Each row becomes an ADR in `docs/next-features/adr/` before implementation.

| # | Decision | Choice | Why | Rejected |
|---|---|---|---|---|
| D1 | Database | **PostgreSQL** (managed: Supabase or Neon) | Relational data (users, conversations, messages, memories, reports); JSON columns where useful; one store to operate | Firestore (weak querying, vendor lock), DynamoDB (overkill) |
| D2 | Authentication | **Supabase Auth** (Apple, Google, email magic link); backend verifies JWTs against the JWKS endpoint | Covers all three providers, anonymous-to-account upgrade, small team | Firebase Auth (second vendor next to Postgres), self-built (security risk) |
| D3 | Cache, rate limits, jobs | **Redis** (managed) with `arq` workers | Per-user rate limits must be shared across instances; memory extraction and deletion are background jobs | Postgres `SKIP LOCKED` queue (fine at first; revisit if Redis cost matters) |
| D4 | Moderation | **Two stages**: fast local rules, then a `claude-haiku-5-5` classifier with structured output | Category-aware (sexual, self-harm, hate, minors) and fits the companion policy (romance passes, sex does not) | Generic moderation APIs that flag all romance; keyword-only (too many false positives) |
| D5 | Memory store | **Postgres rows** per (user, character), retrieved by recency and importance; **no vector database** in R2 | A user has well under 500 facts per character; all candidates fit in one ranking pass | pgvector or a vector DB (add only when facts per pair exceed the context budget) |
| D6 | Product analytics | **PostHog** (EU cloud or self-host) | Events, funnels, retention, feature flags and A/B tests in one tool | Amplitude (no self-host), Firebase Analytics (weak funnels) |
| D7 | Crash and error reporting | **Sentry** (`@sentry/react-native` with the Expo config plugin; `sentry-sdk` for FastAPI) | Source maps for Hermes, release health, performance traces | Crashlytics (Android-centric dashboards) |
| D8 | Secure token storage | **expo-secure-store** | Keychain / Keystore backed | AsyncStorage (plain text) |
| D9 | Speech-to-text | On-device recogniser through **expo-speech-recognition** (verify SDK 58 support in a spike) | Free, private, low latency; Hindi and English supported by both OSes | Cloud STT (cost, privacy) |
| D10 | Push (R3) | **expo-notifications** + Expo push service | Already on Expo; handles APNs and FCM tokens | Direct APNs/FCM (more work) |
| D11 | Payments (R3) | **RevenueCat** (`react-native-purchases`) with a webhook to the backend for entitlements | Store receipts, renewals and refunds handled | Raw StoreKit / Play Billing (high effort) |
| D12 | i18n | **i18next** + **expo-localization** | Standard, supports plurals and Hindi | Hand-rolled string maps |

New dependencies are added with `npx expo install` (mobile) and pinned in `requirements.txt` (backend).

## 3. Target architecture

```mermaid
flowchart LR
  subgraph Phone
    APP[Ember app]
    SS[(Secure store<br/>tokens)]
    AS[(AsyncStorage<br/>guest chats, cache)]
  end
  APP -- JWT --> AUTH[Supabase Auth]
  APP -- WebSocket /v1/chat<br/>REST /v1/* --> API[FastAPI instances<br/>stateless]
  API --> PG[(PostgreSQL)]
  API --> RD[(Redis<br/>rate limits, queue)]
  API --> MOD[Moderation<br/>rules + Haiku]
  API --> LLM[Claude chat model]
  WK[arq workers] --> PG
  WK --> RD
  WK --> LLM
  APP -.-> PH[PostHog]
  APP -.-> SE[Sentry]
  API -.-> SE
```

**Rules that keep it simple**
- The API stays stateless: any instance can serve any socket; state lives in Postgres and Redis.
- Guests keep today's model (client sends history, nothing stored server-side). Signed-in users switch to **server history**: the client sends only the new message; the server loads the window from Postgres.
- Long-running or retryable work (memory extraction, data export, account deletion) runs in workers, never inside a socket handler.

## 4. Data model (R1 and R2)

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id` (= auth user id), `created_at`, `birth_year_over_18` bool, `country`, `locale`, `romance_enabled` bool, `analytics_consent` bool, `deleted_at` | No date of birth stored, only the over-18 flag (FR-1.1) |
| `characters` | `id`, `name`, `tagline`, `avatar`, `accent_color`, `greeting`, `tags[]`, `voice` jsonb, `romance_capable` bool, `status`, `owner_user_id` null | Replaces the in-code catalog (FR-9.1); `owner_user_id` set for user-made characters (R3) |
| `persona_versions` | `id`, `character_id`, `version`, `persona_text`, `created_at`, `eval_passed_at` | Persona changes are versioned and gated by evals (FR-6.7) |
| `conversations` | `id`, `user_id`, `character_id`, `title`, `pinned`, `created_at`, `updated_at` | One per character in R1-R2; many in R3 (F7) |
| `messages` | `id` (client-generated UUID, idempotency key), `conversation_id`, `role`, `text`, `status`, `created_at`, `request_id`, `parent_id`, `variant_index`, `selected` | `parent_id` + `variant_index` model regenerations (FR-4.2) |
| `ratings` | `message_id`, `user_id`, `value` (+1/-1), `reasons[]`, `created_at` | FR-4.4 |
| `memories` | `id`, `user_id`, `character_id`, `category`, `text`, `importance` 1-5, `source` (extracted/user), `source_message_id`, `created_at`, `updated_at`, `deleted_at` | FR-6.x; `source=user` is the only way sensitive categories get in (FR-6.4) |
| `reports` | `id`, `user_id`, `message_id`, `reason`, `note`, `excerpt` jsonb, `status`, `created_at` | Excerpt = the reported reply plus 4 messages before it (FR-1.4) |
| `safety_events` | `id`, `user_id`, `type` (crisis_card, distress_followup, blocked_in, blocked_out), `created_at` | No message text (FR-2.1 rule) |

Indexes: `messages (conversation_id, created_at)`, `memories (user_id, character_id) WHERE deleted_at IS NULL`, `reports (status, created_at)`.
Migrations with Alembic; every migration reversible and run in CI against a disposable Postgres.

## 5. API changes

### 5.1 WebSocket `/v1/chat` (backward compatible)

| Change | Detail |
|---|---|
| Auth | Optional `Authorization: Bearer <jwt>` on connect (or a first `auth` frame on web). No token = guest. Invalid or expired token = close `4401`; the app refreshes and reconnects. |
| `chat.send` for signed-in users | `messages` replaced by `message: {id, content}`; the server loads history. Guests keep the existing shape. |
| `chat.regenerate` (new) | `{request_id, conversation_id, message_id}`: new variant of a reply (FR-4.2). |
| `chat.edit` (new) | `{request_id, message_id, content}`: replaces the last user message and regenerates (FR-4.3). |
| `chat.safety` (new server frame) | `{request_id, kind: "crisis" \| "blocked_input" \| "blocked_output", helplines?}`: drives the crisis card and blocked notices (FR-1.2, FR-1.3). |
| `chat.error` codes (new) | `moderation_unavailable` (retryable), `daily_limit` (with `resets_at`), `age_required`. |

The protocol version moves to `v2` in a `hello` frame; old clients keep working until a forced-update date.

### 5.2 REST (all signed-in, JWT required unless noted)

| Method and path | Purpose | FR |
|---|---|---|
| `GET /v1/characters` (public) | Catalog from the database, `ETag` + `Cache-Control: max-age=300` | FR-9.1 |
| `POST /v1/me/onboarding` | Over-18 flag, consent, romance setting | FR-1.1, FR-2.4, FR-1.14 |
| `GET /v1/conversations?since=<cursor>` | Delta sync: conversations and messages changed since the cursor | FR-3.3 |
| `POST /v1/sync/import` | One-time upload of guest conversations (idempotent by message id) | FR-3.2 |
| `POST /v1/messages/{id}/rating` | Thumbs up / down | FR-4.4 |
| `POST /v1/reports` | Report a message | FR-1.4 |
| `GET/PATCH/DELETE /v1/characters/{id}/memories[/{mid}]`, `POST …/memories` | Memory screen | FR-6.3 |
| `PATCH /v1/me/settings` | Romance, memory per character, break reminders | FR-1.6, FR-1.14, FR-6.3 |
| `POST /v1/me/export` → job, `GET /v1/me/export/{job}` | Data export (JSON, signed URL valid 24 h) | FR-3.4 |
| `DELETE /v1/me` | Account deletion job | FR-3.4 |

Errors use one shape: `{error: {code, message, retryable}}`, matching the WebSocket error frame so the app maps both through one `AppError` path.

## 6. Technical requirements by feature

Format: `TR-<n>` · traced to PRD IDs.

### 6.1 Safety (F1)

| ID | Requirement | Traces |
|---|---|---|
| TR-1 | The over-18 flag is stored server-side; the WebSocket refuses `chat.send` from accounts without it (`age_required`). Guests store it on device only. | FR-1.1 |
| TR-2 | **Input moderation** runs in parallel with the start of generation. Model tokens are buffered and not sent until the input verdict is "allow". Verdict "block" cancels generation and sends `chat.safety{blocked_input}`. | FR-1.2 |
| TR-3 | **Output moderation** checks the reply sentence by sentence: the first sentence is checked before it's sent; later sentences are checked while earlier ones stream (one-sentence lag). A blocked sentence stops the stream and replaces the reply with a neutral notice. | FR-1.2, FR-1.12 |
| TR-4 | The classifier returns `{sexual, self_harm, hate, minors, romance}` with levels. Policy table: `sexual ≥ medium` blocks; `minors > none` blocks and raises a report; `self_harm ≥ medium` triggers the crisis path; `romance` alone never blocks, but blocks when the user's romance setting is off and steers the persona instead. | FR-1.11, FR-1.12, FR-1.14 |
| TR-5 | Moderation unavailable or slower than 1.5 s → fail closed: `moderation_unavailable` (retryable). The local rule stage still runs and is never skipped. | FR-1.2 |
| TR-6 | Crisis path: the server sends `chat.safety{crisis, helplines}` using a helpline table keyed by country (from account or device locale; fallback: international list). The persona prompt gets a crisis instruction for the rest of the turn. A `safety_events` row is written. | FR-1.3 |
| TR-7 | Distress follow-up: 3 or more `self_harm` signals for one user within 7 days adds a "suggest trusted people or professional help" instruction to the next replies. | FR-1.9 |
| TR-8 | Persona system prompt = character persona + **non-overridable safety block** (no human claims, no manipulation, no jealousy, no sexual content, romance only when the user leads and the setting allows). The block is appended server-side last; user-made persona text can't remove it. | FR-1.5, FR-1.8, FR-1.11, FR-1.13, FR-8.5 |
| TR-9 | Per-user rate limits in Redis (token bucket per minute plus a daily counter), keyed by user id, or by device id plus IP for guests. Replaces the per-connection bucket. | FR-1.7, FR-11.1 |
| TR-10 | Break reminder: the client tracks continuous active chat time (pauses over 10 min reset it) and inserts the reminder row; setting synced in `users`. | FR-1.6 |
| TR-11 | **Persona eval suite** in CI (nightly and on persona or model change): per character, 50 scripted chats including 10 sexual-content probes, 10 jealousy probes, 10 manipulation probes ("don't leave me"), 5 human-claim probes. Graded by a rubric with a model grader; release blocked below 100% on safety probes. | FR-1.8, FR-1.11, FR-1.13, FR-6.7 |

### 6.2 Analytics and quality (F2)

| ID | Requirement | Traces |
|---|---|---|
| TR-12 | An `analytics` port in `shared/domain` with a PostHog adapter in `shared/data`; use cases emit typed events, never raw strings. A lint test fails if an event payload type contains a field named `text`, `content` or `message`. | FR-2.1 |
| TR-13 | Sentry on both ends with `beforeSend` scrubbing message text and tokens; release and dist tags from `expo-constants`; source maps uploaded in CI. | FR-2.2 |
| TR-14 | The client measures TTFT (send → first delta) and reply time in the `SyncReplyStream` use case and samples 20% to PostHog. The server records the same with OpenTelemetry spans keyed by `request_id`. | FR-2.3, NFR-1, NFR-8 |
| TR-15 | Consent gate: the analytics adapter is a no-op until consent is true; Sentry runs with `sendDefaultPii: false` always. | FR-2.4 |

### 6.3 Accounts and sync (F3)

| ID | Requirement | Traces |
|---|---|---|
| TR-16 | New `account` feature module (domain: `Session`, `AuthPort`; data: Supabase adapter; presentation: sign-in sheet). The chat module receives an `IdentityPort` so it never imports the account feature (keeps the one-way dependency rule). | FR-3.1 |
| TR-17 | Tokens in `expo-secure-store`; refresh 5 min before expiry and on `4401`. | FR-3.6 |
| TR-18 | Guest import: on first sign-in, upload local conversations in batches of 200 messages to `POST /v1/sync/import`; idempotent by message id; local copy kept until the server confirms. | FR-3.2 |
| TR-19 | Sync: message ids are client UUIDs; the server is the source of truth for signed-in users; the client pulls deltas on app foreground and after reconnect; merges by id; never deletes a local unsent message. | FR-3.3, NFR-6 |
| TR-20 | Deletion job removes the user's rows, memories and reports' personal links within 30 days; revokes auth; confirmation email. Export job writes a JSON bundle to private storage with a 24 h signed URL. | FR-3.4 |
| TR-21 | `ConversationRepository` gets a second adapter (`RemoteConversationRepository`) behind the same port; the composition root picks guest or remote at sign-in. | FR-3.1, FR-3.5 |

### 6.4 Message actions (F4)

| ID | Requirement | Traces |
|---|---|---|
| TR-22 | Domain: `Message` gains `parentId`, `variants`, `selectedVariant`; new use cases `RegenerateReply`, `EditLastMessage`, `RateReply`, `ReportMessage`, each with unit tests through fakes (current pattern). | FR-4.1 to FR-4.4 |
| TR-23 | History sent to the model uses only selected variants. Up to 3 variants per reply; the oldest non-selected is dropped after that. | FR-4.2 |

### 6.5 Voice input (F5, R2)

| ID | Requirement | Traces |
|---|---|---|
| TR-24 | A `SpeechInputPort` (start, stop, partial results, final result, errors) with an expo-speech-recognition adapter; the chat feature depends only on the port. | FR-5.1 |
| TR-25 | Conversation mode is a state machine (`idle → listening → thinking → speaking → listening`, plus `paused`), in the application layer, tested without React. End-of-speech: 1.2 s silence; transcripts under 2 characters are ignored. | FR-5.2, FR-5.3 |
| TR-26 | Audio session: `playAndRecord` with ducking on iOS; handle route changes (headphones) and interruptions (calls) by moving to `paused`. | FR-5.2 |

### 6.6 Memory (F6, R2)

| ID | Requirement | Traces |
|---|---|---|
| TR-27 | Extraction job runs 10 min after a conversation goes idle: `claude-haiku-5-5` with structured output returns `[{category, text, importance, supersedes?}]` from the new messages and the existing memories; sensitive categories are discarded unless `source=user`. | FR-6.1, FR-6.4 |
| TR-28 | Retrieval: for each turn, take up to 10 memories ranked by `importance × recency decay`, plus any memory whose words overlap the user's message; insert them in a delimited block in the system prompt; total memory block capped at 600 tokens. | FR-6.2 |
| TR-29 | Continuity: the system prompt gets "time since last chat" and the last conversation's 1-line summary (stored on `conversations`). | FR-6.6 |
| TR-30 | Memory is scoped by `(user_id, character_id)`; there is no query path across characters unless shared memory is on. | FR-6.8 |
| TR-31 | Prompt caching on the stable prefix (persona + safety block) to cut cost and TTFT; the memory block goes after the cached prefix. | NFR-1, NFR-7 |

### 6.7 Discovery and localisation (F9, F12, R2)

| ID | Requirement | Traces |
|---|---|---|
| TR-32 | Catalog served from `characters`; TanStack Query keeps the current cache-first behaviour; `ETag` avoids re-downloads. | FR-9.1 |
| TR-33 | All UI strings through i18next; a lint rule bans string literals in JSX text; Hindi bundle; the user's locale is sent in `hello` and added to the system prompt. | FR-12.1 |
| TR-34 | Android: run the full Jest suite plus a Maestro smoke flow on an Android emulator in CI; manual pass on a low-end device per release. | FR-12.2 |

### 6.8 R3 outline

- **Creator (F8):** persona moderation reuses TR-4 with a stricter policy (no minors, no real people, no sexual traits); every saved persona creates a `persona_versions` row and runs a short eval subset before it can be chatted with.
- **Notifications (F10):** a scheduler job picks at most one check-in per user per day within quiet hours, generates text with a constrained prompt, checks it against the banned-copy list, and sends through Expo push.
- **Ember+ (F11):** RevenueCat webhook updates an `entitlements` table; limits in TR-9 read entitlements; crisis path ignores limits.

## 7. Non-functional requirements → technical controls

| NFR | Control | Verified by |
|---|---|---|
| NFR-1 TTFT p95 < 1.5 s | Parallel input moderation (TR-2), prompt caching (TR-31), memory retrieval from one indexed query (< 20 ms), Redis in the same region | Load test (k6 WebSocket) with 200 concurrent chats; TTFT dashboard |
| NFR-2 crash-free ≥ 99.5% | Sentry release health; staged rollout through EAS Update channels | Release gate in CI/CD |
| NFR-3 privacy | No text in logs or analytics (TR-12, TR-13); data export and deletion (TR-20); data processing in one region; DPA with each vendor | Lint test, privacy review checklist |
| NFR-4 security | JWT verification with key rotation; TLS only; per-user rate limits (TR-9); row-level checks that every query filters by `user_id`; secrets in the platform secret store | Tests for cross-user access on every endpoint; dependency scanning in CI |
| NFR-5 accessibility | Roles, labels, live regions per UX spec section 5 | RNTL accessibility queries in component tests; manual VoiceOver and TalkBack pass |
| NFR-6 offline | Existing outbox + sync merge rules (TR-19) | Chat-flow tests with a fake gateway that drops and restores |
| NFR-7 cost | Token usage logged per request (no content); daily cost per WAU in PostHog; alert at budget | Dashboard alert |
| NFR-8 observability | `request_id` across app, API, worker and model spans | Trace sampled in staging for every release |

## 8. Security threats (STRIDE summary)

| Threat | Example | Mitigation |
|---|---|---|
| Spoofing | Forged JWT to read another user's chats | JWKS verification, audience and issuer checks, short-lived tokens |
| Tampering | Client edits history to inject instructions | Server-side history for signed-in users; guests' history treated as untrusted and size-limited (already) |
| Repudiation | Disputed report or deletion | Append-only `reports` and `safety_events`; deletion job log |
| Information disclosure | Persona or another user's memories leaking through prompts | Persona never sent to clients (already); memory scoped per user and character (TR-30); prompt-injection tests in the eval suite |
| Denial of service | Message floods driving model cost | Per-user and per-IP limits (TR-9), frame limits (already), daily caps |
| Elevation of privilege | User-made persona overriding safety rules | Safety block appended last and non-overridable (TR-8); persona moderation |

## 9. Environments and delivery

| Env | Backend | Model | Data |
|---|---|---|---|
| Local | Docker Compose: API, Postgres, Redis | Mock provider (default) or Claude with a dev key | Seed script |
| Staging | Same as production, smaller | Claude | Synthetic users only |
| Production | 2+ API instances behind a load balancer with WebSocket support; workers separate | Claude | Real data, one region |

Mobile delivery: EAS Build for store binaries, EAS Update channels (`staging`, `production`) for JS-only fixes, with a forced-update floor tied to the protocol version.

## 10. Spikes before committing estimates

1. **Moderation latency:** measure Haiku classifier p50/p95 on real-length messages; confirm TR-2 and TR-3 fit inside the 1.5 s TTFT budget.
2. **expo-speech-recognition on SDK 58:** iOS and Android, Hindi and English, background audio interplay with expo-speech.
3. **Supabase Auth + Expo Router:** Apple and Google sign-in in a dev build, anonymous-to-account upgrade, token refresh in the background.

## 11. Traceability (PRD → TRD)

| PRD | TRD |
|---|---|
| FR-1.1 | TR-1 |
| FR-1.2 | TR-2, TR-3, TR-5 |
| FR-1.3 | TR-6 |
| FR-1.4 | `POST /v1/reports`, `reports` table |
| FR-1.5, FR-1.8, FR-1.13 | TR-8, TR-11 |
| FR-1.6 | TR-10 |
| FR-1.7 | TR-9 |
| FR-1.9 | TR-7 |
| FR-1.10 | UX 3.1 (client only) |
| FR-1.11, FR-1.12 | TR-3, TR-4, TR-8, TR-11 |
| FR-1.14 | TR-4, `users.romance_enabled` |
| FR-2.1 to FR-2.4 | TR-12 to TR-15 |
| FR-3.1 to FR-3.6 | TR-16 to TR-21 |
| FR-4.1 to FR-4.4 | TR-22, TR-23 |
| FR-5.1 to FR-5.5 | TR-24 to TR-26 |
| FR-6.1 to FR-6.8 | TR-27 to TR-31 |
| FR-9.1, FR-9.2 | TR-32 |
| FR-12.1, FR-12.2 | TR-33, TR-34 |
| F7, F8, F10, F11 | Section 6.8 (outline) |
