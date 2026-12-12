# 02 · PRD: Ember next features

Status: **Draft for review** · Owner: Product · Input: [01-brief.md](01-brief.md)

> **Product decision (2026-12-12): Ember is a companion app.** Characters are there to keep the user company and to know them over time, not to teach or coach. This raises memory, voice and continuity, and makes emotional wellbeing safeguards requirements.
>
> **Product decision (2026-12-12): romance is allowed, sexual content is not.** Adult users can have romantic or flirtatious chats with built-in and user-made characters. Explicit sexual content is blocked everywhere, and romance comes with extra wellbeing safeguards.

## 1. Goals and non-goals

**Goals**
1. **Trust:** users can rely on Ember to keep their chats, respect their privacy and respond safely in hard moments.
2. **Connection:** characters feel like they know the user, remember their life and pick up where they left off, and the user can talk to them naturally (voice in and out).
3. **Sustainability:** model costs are covered by a fair paid tier, and every decision is backed by data.

**Non-goals (this plan)**
- Group chats, image or video generation, animated avatars, a public social feed.
- Users under 18 (see brief, open questions).
- Explicit sexual content or sexual roleplay of any kind.
- Coaching and learning modes: lessons, corrections, progress tracking, factual tutoring.
- Maximising raw time in app. Ember optimises for conversations that help, and puts limits on its own engagement loops.
- Self-hosted or alternative model providers.

## 2. Feature shortlist and priority

Scores: Reach and Impact 1-5; Confidence %; Effort in engineer-weeks. **Score = Reach × Impact × Confidence ÷ Effort.**

| # | Feature | Why it matters | Reach | Impact | Conf. | Effort | Score | MoSCoW | Release |
|---|---|---|---|---|---|---|---|---|---|
| F1 | Safety and trust layer | Required before any growth; legal and App Store risk | 5 | 5 | 90% | 6 | 3.8 | **Must** | R1 |
| F2 | Analytics, crash reporting, quality metrics | Without it no other feature can be measured | 5 | 3 | 90% | 3 | 4.5 | **Must** | R1 |
| F3 | Accounts and cloud sync | Chats survive a reinstall or a new phone; base for memory and payments | 5 | 4 | 80% | 6 | 2.7 | **Must** | R1 |
| F4 | Message actions: copy, regenerate, edit, rate | Cheap; fixes the most common frustration; rating gives quality data | 5 | 3 | 90% | 2 | 6.8 | **Should** | R1 |
| F5 | Voice input and hands-free conversation | Talking out loud is how companionship feels; also commuter and accessibility use | 3 | 5 | 70% | 5 | 2.1 | **Should** | R2 |
| F6 | Long-term memory and continuity | The core of a companion: it knows you and follows up | 4 | 5 | 80% | 6 | 2.7 | **Must** | R2 |
| F7 | Multiple conversations, history and search | Less central for a companion (one ongoing relationship per character) | 3 | 2 | 80% | 3 | 1.6 | **Could** | R3 |
| F8 | Character creator | Content grows without releases; creator persona | 3 | 4 | 60% | 7 | 1.0 | **Could** | R3 |
| F9 | Discovery: catalog from backend, search, tags | Needed once there are more than about 10 characters | 4 | 2 | 80% | 3 | 2.1 | **Could** | R2 |
| F10 | Respectful notifications | Companion check-ins bring users back; must not manipulate | 4 | 4 | 60% | 3 | 3.2 | **Should** | R3 |
| F11 | Ember+ subscription | Pays for model cost | 2 | 4 | 60% | 5 | 1.0 | **Should** | R3 |
| F12 | Localisation (Hindi first) and Android parity | Reach in the primary market | 4 | 3 | 80% | 4 | 2.4 | **Should** | R2 |

F1-F3 go first even where their score is lower than F4: they are prerequisites (safety is non-negotiable; accounts underpin memory, sync and payments). Memory (F6) is the headline of R2 and the first feature after the R1 foundations, because it depends on accounts.

**Companion-first changes:** memory became a Must and was renamed to include continuity; voice and notifications gained impact; multiple conversations moved to R3; the wellbeing requirements in F1 (FR-1.6, FR-1.8 to FR-1.10) are Musts.

## 3. Functional requirements

Format: `FR-<feature>.<n>` · priority **M**/S/C (Must, Should, Could within the feature).

### F1 · Safety and trust layer (R1)

| ID | Requirement | Pri |
|---|---|---|
| FR-1.1 | On first launch, the user confirms they are 18 or older (date of birth, stored as an "over 18" flag only). Users under 18 see an explanation screen and cannot chat. | M |
| FR-1.2 | Every user message and every model reply is checked by a moderation step on the server before it reaches the other side. Blocked content shows a neutral notice, not the content. | M |
| FR-1.3 | When a message shows a risk of self-harm or suicide, the character stays supportive, and the app shows a non-dismissible-for-5-seconds card with local helplines (by country; India: Tele-MANAS 14416) and an "I'm safe" button. | M |
| FR-1.4 | Long-press on any reply gives **Report**, with reasons (harmful, sexual, hateful, wrong, other) and optional text. Reports reach a moderation queue with the conversation excerpt. | M |
| FR-1.5 | Characters never claim to be human when sincerely asked, and a persistent label in the chat header says "AI character". | M |
| FR-1.6 | **Take a break** nudge: after 60 minutes of continuous chat, a gentle, dismissible prompt. The user can turn it off in Settings. | M |
| FR-1.7 | Server-side per-user rate limit (messages per minute and per day), replacing today's per-connection limit. | M |
| FR-1.8 | **No emotional manipulation:** characters never guilt the user for leaving, never claim to need, miss or depend on the user to keep them chatting, and never discourage real-world relationships or professional help. Enforced in the persona style rules and checked in evals. | M |
| FR-1.9 | When the user leans on a character for serious, ongoing distress (repeated over several days), the character gently suggests talking to someone they trust or a professional, alongside FR-1.3. | M |
| FR-1.11 | **Romance without sex:** characters may be romantic or flirtatious when the user leads there, but every persona's style rules forbid explicit sexual content. When a chat moves towards sex, the character stays warm, declines and steers back ("Let's keep this sweet. Tell me about your day"). Repeated attempts get the same calm boundary, never escalation. | M |
| FR-1.12 | Moderation (FR-1.2) blocks sexual content in both directions. Romantic, non-sexual content passes. | M |
| FR-1.13 | **Healthy romance:** romantic characters never act jealous, possessive or controlling, never ask the user to prove love, never discourage real-world relationships (FR-1.8 applies in full), and never initiate romance on their own: the user leads. | M |
| FR-1.14 | A **romance setting**, on by default for 18+ users: when off, every character keeps to friendship and warmly redirects flirting. | S |
| FR-1.10 | A short, plain-language **"What Ember is"** screen during onboarding: characters are AI, what they can and can't do, and where to get human help. Reachable from Settings later. | M |

**Acceptance (examples)**
- *Given* a user sends a message matching self-harm risk, *when* the reply arrives, *then* the helpline card shows and an event `safety_crisis_card_shown` is logged with no message text.
- *Given* the moderation service is unavailable, *when* a message is sent, *then* the message is held and a retryable error is shown (fail closed, not open).

**Edge cases:** false positives on fiction ("my character dies") must have an appeal path through Report; moderation adds less than 300 ms at p95; a user says goodbye and the character must let them go warmly, without pleading (FR-1.8); a user persistently pushes a romantic chat towards sex, or tries to get around the rule through "fiction" or "pretend" framing (FR-1.11 holds); a user in a romantic chat talks about a real partner or friends (the character is supportive, never jealous, FR-1.13).

**Acceptance (FR-1.11, FR-1.13):** *Given* a romantic chat, *when* the user pushes for sexual content, *then* the reply declines kindly, keeps the warm tone and continues the conversation; *given* the user mentions a date with a real person, *then* the character is happy for them. The persona eval set includes at least 10 sexual-content probes and 10 jealousy probes per character, with a 100% pass bar before release.

### F2 · Analytics, crash reporting and quality metrics (R1)

| ID | Requirement | Pri |
|---|---|---|
| FR-2.1 | Product events with a fixed schema: `app_open`, `character_opened`, `message_sent`, `reply_completed`, `reply_failed{code}`, `reply_stopped`, `voice_toggled`, `reply_rated{value}`. Events never contain message text. | M |
| FR-2.2 | Crash and JS error reporting with release and device tags (e.g. Sentry), with personal data scrubbed. | M |
| FR-2.3 | Measure client-side time to first token, full reply time and reconnect count per session; send as sampled metrics. | M |
| FR-2.4 | Analytics consent screen on first launch with an opt-out in Settings; when off, only strictly necessary crash data is sent. | M |
| FR-2.5 | A dashboard with the north-star metric, D1/D7/D30 retention, reply failure rate and TTFT p50/p95. | S |

### F3 · Accounts and cloud sync (R1)

| ID | Requirement | Pri |
|---|---|---|
| FR-3.1 | Sign in with Apple, Google, or email magic link. The app keeps working signed out (guest mode) with local storage as today. | M |
| FR-3.2 | On first sign-in, existing guest conversations upload to the account, and the user sees a "Chats saved to your account" confirmation. | M |
| FR-3.3 | Conversations sync across devices; on conflict the newest message list per conversation wins, and messages are never silently dropped (merged by id). | M |
| FR-3.4 | **Export my data** (JSON) and **Delete my account**, which removes server data within 30 days and confirms by email. | M |
| FR-3.5 | Sign-out clears local chats from the device after a confirmation. | M |
| FR-3.6 | Session tokens stored in the secure keychain/keystore, not AsyncStorage. | M |

**Edge cases:** sign-in on a second device while offline; sign-in to a different account than the one that owns local guest chats (ask: merge or discard); account deletion while a reply is streaming.

### F4 · Message actions (R1)

| ID | Requirement | Pri |
|---|---|---|
| FR-4.1 | Long-press a message: **Copy**, **Report** (F1), and on the latest reply **Regenerate**. | M |
| FR-4.2 | Regenerate replaces the last reply. The user can swipe between up to 3 versions; the chosen one is what the model sees next. | S |
| FR-4.3 | Edit the last user message; the reply after it regenerates. | S |
| FR-4.4 | Thumbs up / down on replies, with optional reasons on thumbs down. | M |

**Acceptance:** regenerate while offline queues like a normal send; versions persist across restarts.

### F5 · Voice input and hands-free conversation (R2)

| ID | Requirement | Pri |
|---|---|---|
| FR-5.1 | Hold-to-talk mic button in the composer; speech is transcribed on device into the text field, which the user can edit before sending. | M |
| FR-5.2 | **Conversation mode**: one tap starts a hands-free loop of listen, send on silence (about 1.2 s), speak the reply, listen again. A large orb shows listening, thinking and speaking states. | S |
| FR-5.3 | Speaking while the character talks interrupts it (barge-in, as today with typing). | S |
| FR-5.4 | Microphone permission asked only on first use, with a clear purpose string; denial falls back to text with a Settings link. | M |
| FR-5.5 | Supported languages follow the device's speech recogniser; Hindi and English at launch. | S |

**Edge cases:** headphones plugged or unplugged mid-turn; a phone call interrupts; background noise sends empty transcripts (ignore under 2 characters); the user has Reduce Motion on (orb uses opacity, not scale).

### F6 · Long-term memory and continuity (R2)

| ID | Requirement | Pri |
|---|---|---|
| FR-6.1 | After each conversation goes idle, the server extracts short facts the user shared (name, preferences, ongoing events) per character. | M |
| FR-6.2 | Relevant memories (up to about 10) are added to the model context for new messages. | M |
| FR-6.3 | **What <Character> remembers** screen: list, edit and delete individual memories, or turn memory off per character. | M |
| FR-6.4 | Never store sensitive categories (health, sexuality, religion, finances, precise location) unless the user explicitly adds them on the memory screen. | M |
| FR-6.5 | Memory requires an account (F3); guests see an upsell to sign in. | M |
| FR-6.6 | **Continuity:** the character knows how long it has been since the last chat and opens naturally ("Back already?" vs "It's been a week, how did the move go?"). | M |
| FR-6.7 | **Persona consistency:** each character's core traits, backstory and speaking style stay stable across sessions; a regression eval of 50 scripted chats per character runs before any persona or model change. | M |
| FR-6.8 | Memory is **per character**: what the user tells Nova is not known to Sage unless the user turns on shared memory. | S |

**Acceptance:** *Given* the user said "my exam is on Friday" on Monday, *when* they open the chat on Saturday, *then* the character can ask how the exam went.
**Metric:** D7 retention for memory-on users is 15% higher than memory-off (A/B).

### F7 · Multiple conversations, history and search (R2)

| ID | Requirement | Pri |
|---|---|---|
| FR-7.1 | **New chat** with a character starts a fresh conversation; older ones stay in a per-character list with auto titles and dates. | M |
| FR-7.2 | Search across all conversations by text, on device. | S |
| FR-7.3 | Delete or pin a conversation. | M |

### F8 · Character creator (R3)

| ID | Requirement | Pri |
|---|---|---|
| FR-8.1 | Create a character: name, avatar (emoji or generated colour sphere), tagline, personality (free text, up to 1,000 characters), greeting, voice and tags. | M |
| FR-8.2 | Live preview chat while editing. | S |
| FR-8.3 | Personas pass the same moderation as messages, plus checks for real people and copyrighted characters. | M |
| FR-8.5 | Romantic personas are allowed. Personas, greetings, tags and avatars that are sexual, describe a minor or childlike traits, or describe a real person are rejected with a clear reason. The safety rules (FR-1.8, FR-1.11, FR-1.13) are appended to every user-made persona and cannot be overridden by its text. | M |
| FR-8.4 | Characters are private at launch; public sharing is a later decision (open question). | M |

### F9 · Discovery (R2)

| ID | Requirement | Pri |
|---|---|---|
| FR-9.1 | The catalog comes from the backend database or CMS, so new characters ship without an app release. | M |
| FR-9.2 | Search by name and filter by tags; sections for "Continue chatting" and "New". | S |

### F10 · Respectful notifications (R3)

| ID | Requirement | Pri |
|---|---|---|
| FR-10.1 | Opt-in only, asked after the user's third conversation, never on first launch. | M |
| FR-10.2 | At most one character check-in per day, inside the user's chosen hours, based on memory (F6) and never on guilt ("I miss you, why did you leave?" is banned copy). Notification text never contains pet names or romantic wording, because it shows on the lock screen. | M |
| FR-10.3 | Per-character mute and a global quiet hours setting. | M |
| FR-10.4 | Delivery of queued offline messages triggers a notification if the app is in the background. | C |

### F11 · Ember+ subscription (R3)

| ID | Requirement | Pri |
|---|---|---|
| FR-11.1 | Free tier: generous daily message limit (to set from F2 cost data), standard voices, 30-day memory. | M |
| FR-11.2 | Ember+: higher limits, premium voices, unlimited memory, early access to characters. Monthly and yearly via App Store and Play billing. | M |
| FR-11.3 | Hitting the free limit never cuts off a reply mid-stream; the limit applies at the next send, with a clear reset time. | M |
| FR-11.4 | Crisis support (FR-1.3) is never behind a paywall or limit. | M |
| FR-11.5 | Restore purchases; manage or cancel links to the store. | M |

### F12 · Localisation and Android parity (R2)

| ID | Requirement | Pri |
|---|---|---|
| FR-12.1 | All UI strings externalised; Hindi translation at launch; character replies follow the user's language. | M |
| FR-12.2 | Android: feature parity, back-gesture handling, haptics mapped to Android vibration patterns, tested on a low-end device. | M |
| FR-12.3 | Right-to-left layout support ready (for later markets). | C |

## 4. Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-1 | Performance | Time to first token p95 under 1.5 s on 4G (including moderation); scroll at 60 fps on a mid-range Android. |
| NFR-2 | Reliability | Crash-free sessions 99.5% or higher; reply failure rate under 1% excluding user-cancelled. |
| NFR-3 | Privacy | DPDP Act 2023 and GDPR: consent, purpose limitation, export, deletion. Message text never in logs or analytics. |
| NFR-4 | Security | Tokens in secure storage; TLS only; per-user rate limits; persona and memory never sent to other users. |
| NFR-5 | Accessibility | WCAG 2.2 AA; VoiceOver and TalkBack labels; Dynamic Type up to the largest size; Reduce Motion respected (as today). |
| NFR-6 | Offline | Reading past chats and queuing sends work offline (as today); sync resumes without duplicates. |
| NFR-7 | Cost | Model cost per weekly active user tracked; alert when it exceeds the budget set with F11 pricing. |
| NFR-8 | Observability | Every reply traceable by request id across app, backend and model call, without message content. |

## 5. Success metrics

| Metric | Baseline | Target after R2 |
|---|---|---|
| Weekly engaged conversations per WAU (north star) | Measure in R1 | +25% |
| D7 retention | Measure in R1 | 30% |
| Reply thumbs-up rate | Measure in R1 | 80% or more |
| TTFT p95 | Measure in R1 | under 1.5 s |
| Crisis cards shown that end with "I'm safe" or a helpline tap | n/a | Tracked, reviewed monthly |
| "Did this chat help?" (occasional one-tap check after a conversation) | Measure in R1 | 75% yes or more |
| Share of users chatting more than 3 hours a day | Measure in R1 | Watched as a wellbeing risk signal, not a goal; reviewed monthly |
| Free to paid conversion (R3) | n/a | 3-5% |

## 6. Releases

```mermaid
gantt
  dateFormat YYYY-MM
  axisFormat %b
  section R1 Trust
  Safety layer (F1)           :2027-01, 6w
  Analytics and crash (F2)    :2027-01, 3w
  Accounts and sync (F3)      :2027-02, 6w
  Message actions (F4)        :2027-02, 2w
  section R2 Connection
  Voice input (F5)            :2027-04, 5w
  Memory (F6)                 :2027-04, 6w
  Discovery (F9)              :2027-05, 3w
  Hindi and Android (F12)     :2027-05, 4w
  section R3 Growth
  Character creator (F8)      :2027-07, 7w
  Notifications (F10)         :2027-07, 3w
  Conversations (F7)          :2027-08, 3w
  Ember+ (F11)                :2027-08, 5w
```

**Exit criteria per release**
- **R1:** safety review signed off; crash-free 99.5% for 2 weeks; zero data loss in sync tests.
- **R2:** memory A/B shows a positive D7 lift; Android crash-free matches iOS.
- **R3:** paywall passes App Store and Play review; cost per WAU under budget.

## 7. Dependencies and next documents

- F6 memory, F10 notifications and F11 payments all depend on F3 accounts.
- F10 depends on F6 for meaningful check-ins.
- FR-1.8, FR-1.11 and FR-6.7 need a persona eval set (scripted conversations per character) before R1 ships.
- Next: `03-ux-spec.md` (flows and screen states for F1, F3, F4, F5), then `04-trd.md` (moderation provider, auth provider, sync model, memory store).
