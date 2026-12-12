# Ember: real-time AI character chat (React Native + Python)

Ember is a mobile app where you chat with AI characters, each with its own personality. Replies **stream in token by token over a WebSocket**, the app **survives flaky mobile networks**, and the backend **scales horizontally** because it keeps no conversation state.

| | |
|---|---|
| **Mobile** | React Native 0.88 · Expo SDK 58 · Expo Router · TypeScript (strict) · **Feature modules + Clean Architecture** · **TanStack Query** (server state) + **Zustand** (client state) · Reanimated 4 · FlashList v2 |
| **Backend** | Python · FastAPI · WebSockets · Anthropic Claude (streaming) |
| **Quality** | Layer boundaries enforced by ESLint · Jest (mobile) + Pytest (backend) · GitHub Actions CI · typed wire protocol on both ends |

> It runs **without an API key**: the backend ships with a mock model that streams in-character replies, so you can try the whole app in two minutes.

---

## Features

- **Streaming replies** with a live cursor, a "typing…" status, and a **Stop** button that cancels generation on the server.
- **Resilient connection**: auto-reconnect with exponential backoff and jitter, heartbeat detection of half-open sockets, and an offline outbox. A message sent while offline is delivered automatically once the connection is back.
- **Graceful failure**: dropped connections and rate limits become inline errors with a **Retry** button, never a frozen bubble.
- **Offline-first**: conversations persist on device (debounced writes, flushed on background); the character catalog falls back to its last cached copy.
- **Voice mode** (multimodal output): replies are read aloud *while they stream*, sentence by sentence, so the character starts talking with its first sentence instead of after the whole reply. Each character has its own voice, pitch and pace. Sending a message or tapping Stop silences them (barge-in), and any reply can be replayed. All on-device text-to-speech.
- **Lifecycle-aware**: on native, the socket closes 30 s after the app goes to the background, so a quick app switch doesn't kill a streaming reply. It reconnects on foreground, and stale data refetches.
- **Immersive 3D UI**: character cards tilt toward your finger (or mouse) with a moving light glare and layered parallax; avatars are lit 3D spheres with a moon on a real orbit that passes behind and in front of the planet. Cards deal in with a 3D flip, new messages swing in from their side, and the title recedes into the distance as you scroll. No WebGL: it's all transforms on the UI thread (Reanimated 4).
- **Haptics as a language**: one semantic module decides how each moment feels: a soft press on cards, a firm thump on send, a rigid tap on stop, a light tap when the character starts typing, fine rate-limited ticks while tokens stream in, and a soft settle when the reply lands.
- **Accessibility**: roles, labels and live regions on interactive elements; every animation respects the system Reduce Motion setting.

## Architecture: feature modules with clean layers inside

The app is split **by feature first, then by layer**. Each feature is a vertical slice that owns everything it needs, so a team can work on one feature without touching the others.

```mermaid
flowchart LR
  APP["app/<br/>Expo Router routes (thin)"] --> HOME
  CORE["core/<br/>app shell: container,<br/>providers, query client"] -. composes .-> CHM & CHAM
  subgraph HOME["features/home"]
    HS["HomeScreen"]
  end
  subgraph CHAT["features/chat"]
    direction TB
    CHM["module.ts<br/>(wiring)"]
    CP["presentation"] --> CA["application<br/>use cases"] --> CD["domain<br/>rules · ports"]
    CDA["data<br/>WebSocket · storage"] --> CD
  end
  subgraph CHARS["features/characters"]
    direction TB
    CHAM["module.ts<br/>(wiring)"]
    HP["presentation"] --> HA["application"] --> HD["domain"]
    HDA["data<br/>REST · cache"] --> HD
  end
  HOME --> CHAT
  HOME --> CHARS
  CHAT -->|"presentation only"| CHARS
  CHAT & CHARS --> SHARED["shared/<br/>kernel: errors, ports, HTTP,<br/>storage, design system, haptics"]
```

**Two sets of rules, both enforced by [`eslint.config.js`](mobile/eslint.config.js):**

| Rule | What it means |
|---|---|
| **Public API only** | Other code uses a feature through `@/features/<name>` (screens, hooks, types) or `@/features/<name>/module` (UI-free wiring). Everything else in a feature is private. |
| **One-way feature dependencies** | `home → chat → characters`. No cycles: characters never imports chat, and nothing imports home. |
| **Only the UI crosses features** | A feature's `domain` and `application` layers never import another feature. Chat's use cases take a `ChatPartner {id, greeting}`, not a `Character`. |
| **Clean layers inside each feature** | `presentation → application → domain`, `data → domain`. Domain and application stay free of React, Expo and libraries. |
| **Shared kernel** | `shared/` imports no feature; `core/` (the app shell) is imported only by routes. |

The linter catches violations through both `@/` aliases and relative paths, with a message that says which rule was broken.

| Layer (inside a feature) | Contains |
|---|---|
| `domain/` | Entities, pure business rules (`conversationRules.ts`), the feature's **ports** (interfaces) |
| `application/` | One class per use case: `SendMessage`, `CancelReply`, `RetryReply`, `SyncReplyStream`, `GetCharacters`, … |
| `data/` | Adapters that implement the ports: `WebSocketChatGateway`, repositories, DTO mappers |
| `presentation/` | Screens, components, hooks, the Zustand store (implements `ChatStateStore`), the feature's React context |
| `module.ts` | The feature's **composition root**: builds its use cases from ports. `createChatModule(deps)` is the whole chat feature, ready to use. |

What it buys:
- **Modularity:** a feature can be added, removed or handed to another team as one folder. Its public API is two files.
- **Testability:** each feature is tested on its own, through its own module, with fakes for its ports ([`chatFlow.test.ts`](mobile/src/features/chat/__tests__/chatFlow.test.ts)). No mocking library, no React, no other features.
- **Replaceability:** swapping WebSockets for SSE, AsyncStorage for MMKV, or REST for GraphQL means writing one adapter. Use cases and UI don't change.
- **A wire-format firewall:** snake_case DTOs and JSON frames are mapped to domain types at the edge (`characterMapper`, `toReplyEvent`), so backend changes stay in `data/`.

## State management

Two kinds of state, two specialised tools, instead of one global store doing everything:

| | **Server state**: character catalog | **Client state**: live conversations |
|---|---|---|
| Owner | Backend | The device |
| Tool | **TanStack Query** | **Zustand** (vanilla store + selectors) |
| Why | Caching, request dedupe, retries with backoff (transient errors only), refetch on app foreground, loading/error states, and deep links that load data on demand | Synchronous updates about 25 times a second while a reply streams; components subscribe to exactly their slice, so only the streaming bubble re-renders |
| Persistence | Repository falls back to the last cached catalog when offline | Repository with debounced writes (one write per burst, not per token), flushed on background |

Zustand sits behind the chat domain's `ChatStateStore` port, so use cases never import it. The store is created per chat module rather than as a module global, so every test gets an isolated instance. Each feature gets its module through its own React context, so features don't share a global container.

### Why not Redux Toolkit?
RTK + RTK Query would also work. Here, TanStack Query + Zustand covers the same ground with less boilerplate. Pure domain rules (`applyReplyEvent`) already give the testable, reducer-style updates RTK is known for, and they run in a framework-free layer.

## Real-time design

### Wire protocol

The protocol is defined in [`backend/app/chat/protocol.py`](backend/app/chat/protocol.py) and mirrored as a TypeScript discriminated union in [`mobile/src/features/chat/data/realtime/protocol.ts`](mobile/src/features/chat/data/realtime/protocol.ts).

```
client → server   chat.send {request_id, character_id, messages[]} · chat.cancel {request_id} · ping
server → client   chat.started · chat.delta {seq, text} · chat.completed {stop_reason} · chat.error {code, retryable} · pong
```

### Key decisions

| Decision | Why |
|---|---|
| **Stateless server; the client sends recent history** with each request | Any instance can serve any socket, so the server scales horizontally behind a plain load balancer with no sticky sessions or shared session store. The server re-validates and caps history, so the client can't inflate cost. |
| **Server coalesces token deltas** into about 25 frames per second, but sends the first token immediately | Time to first token is what users feel. After that, fewer, larger frames mean fewer JS-bridge crossings and re-renders on low-end Android phones. |
| **Sequence numbers on deltas**; the domain rules drop duplicates and late frames | Safe across retries and reconnects, and nothing is appended after a cancel. |
| **Structural sharing**: rules return the *same object* when nothing changed | `MessageBubble` is memoised, so unchanged bubbles skip rendering and unchanged state skips the disk write. |
| **FlashList v2** with `startRenderingFromBottom` | Recycled cells keep long chats smooth, and the chat-style bottom anchoring needs no `inverted` hacks. |
| **`LLMProvider` interface (Strategy) on the backend** | Swap Claude, a mock, or a self-hosted model without touching the chat pipeline. The mock also lets CI test the real WebSocket path. |
| **Per-connection token bucket + concurrency cap** | Protects model spend and keeps one client from starving others. In a multi-instance deployment it moves to Redis, keyed by user. |

### Project structure

```
mobile/src/
  app/                   Expo Router routes (one-line wrappers around feature screens)
  core/                  app shell: container.ts (composes feature modules), AppProviders, query client
  features/
    chat/                real-time conversations
      domain/            Conversation, ReplyEvent, conversationRules (pure), ports
      application/       SendMessage, CancelReply, RetryReply, SyncReplyStream, RestoreConversations, …
      data/              realtime/ (RealtimeClient, WebSocketChatGateway, protocol), ConversationRepositoryImpl
      presentation/      ChatScreen, components/, hooks/, state/ (Zustand store), ChatModuleContext
      module.ts          wiring: createChatModule(ports), createChatAdapters(infra)
      index.ts           public API (screens, hooks, types)
      __tests__/         rules, use-case flows, realtime client, adapters
    characters/          the character catalog (same layout)
    home/                landing screen composing characters + chat
  shared/
    domain/              AppError, shared ports (Clock, IdGenerator)
    data/                HttpClient, KeyValueStorage
    ui/                  design system: theme tokens, motion (Tilt3D, Entrance), Orb, AuroraBackground, VoiceWave, haptics
    config/              environment (API and WebSocket URLs)
backend/app/
  main.py          REST catalog + /v1/chat WebSocket
  chat/            protocol, session (streaming, cancel, coalescing), history, rate_limit
  llm/             provider interface, Claude provider, mock provider
  characters.py    personas (system prompts stay server-side)
```

## Run it locally

**1. Backend** (Python 3.9+)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

It uses the mock model by default. To use Claude, set `ANTHROPIC_API_KEY` before starting (see [`.env.example`](backend/.env.example)).

**2. App**

```bash
cd mobile
npm install
npx expo start
```

Press `i` for the iOS simulator, `a` for the Android emulator, or `w` for web, or scan the QR code with Expo Go. The app finds the backend automatically: the dev machine's LAN IP on a phone, `10.0.2.2` on the Android emulator. Override with `EXPO_PUBLIC_API_URL`.

**Checks**

```bash
cd mobile && npm run typecheck && npm run lint && npm test
cd backend && pytest -q
```

## What I'd build next

- **Voice input**: streaming speech-to-text, so a conversation can be fully hands-free.
- **Server-side persistence and sync** (Postgres) with resumable streams: reconnect mid-reply and continue from the last `seq`.
- **Auth** (JWT on the WebSocket handshake) and per-user rate limits in Redis.
- **Observability**: time to first token and stream duration per request, plus client-side Sentry and performance traces.
- **E2E tests** with Maestro for the send, stream, stop and retry flows.

## Built with AI in the loop

I used Claude Code as a pair programmer throughout: scaffolding, checking SDK docs for Expo SDK 58 and FlashList v2, writing tests first for the domain rules and the reconnect logic, and driving the app in a browser to verify the streaming, stop, offline and reconnect flows end to end.
