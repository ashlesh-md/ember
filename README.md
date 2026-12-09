# Ember: real-time AI character chat (React Native + Python)

Ember is a mobile app where you chat with AI characters, each with its own personality. Replies **stream in token by token over a WebSocket**, the app **survives flaky mobile networks**, and the backend **scales horizontally** because it keeps no conversation state.

| | |
|---|---|
| **Mobile** | React Native 0.88 · Expo SDK 58 · Expo Router · TypeScript (strict) · **Clean Architecture** · **TanStack Query** (server state) + **Zustand** (client state) · FlashList v2 |
| **Backend** | Python · FastAPI · WebSockets · Anthropic Claude (streaming) |
| **Quality** | Layer boundaries enforced by ESLint · Jest (mobile) + Pytest (backend) · GitHub Actions CI · typed wire protocol on both ends |

> It runs **without an API key**: the backend ships with a mock model that streams in-character replies, so you can try the whole app in two minutes.

---

## Features

- **Streaming replies** with a live cursor, a "typing…" status, and a **Stop** button that cancels generation on the server.
- **Resilient connection**: auto-reconnect with exponential backoff and jitter, heartbeat detection of half-open sockets, and an offline outbox. A message sent while offline is delivered automatically once the connection is back.
- **Graceful failure**: dropped connections and rate limits become inline errors with a **Retry** button, never a frozen bubble.
- **Offline-first**: conversations persist on device (debounced writes, flushed on background); the character catalog falls back to its last cached copy.
- **Voice mode** (multimodal output): finished replies can be read aloud with on-device text-to-speech.
- **Lifecycle-aware**: on native, the socket closes 30 s after the app goes to the background, so a quick app switch doesn't kill a streaming reply. It reconnects on foreground, and stale data refetches.
- **Accessibility**: roles, labels and live regions on interactive elements; haptic feedback on send.

## Clean Architecture

```mermaid
flowchart TB
  subgraph P["presentation (React)"]
    SCR["Screens · components"] --> HK["Hooks"]
    HK --> TQ["TanStack Query<br/>server state"]
    HK --> ZS["Zustand store<br/>client state"]
  end
  subgraph A["application"]
    UC["Use cases<br/>SendMessage · CancelReply · RetryReply<br/>SyncReplyStream · RestoreConversations …"]
  end
  subgraph D["domain (pure TypeScript)"]
    EN["Entities · ReplyEvent"]
    RU["Conversation rules<br/>(pure functions)"]
    PO["Ports (interfaces)<br/>ChatGateway · CharacterRepository<br/>ConversationRepository · ChatStateStore"]
  end
  subgraph DA["data (adapters)"]
    GW["WebSocketChatGateway<br/>+ RealtimeClient"]
    RP["Repositories<br/>HTTP · AsyncStorage"]
  end
  DI["di/container.ts<br/>composition root"]

  HK -->|calls| UC
  UC --> RU
  UC --> PO
  ZS -. implements .-> PO
  GW -. implements .-> PO
  RP -. implements .-> PO
  DI -. wires .-> P & A & DA
  GW <-->|WebSocket| BE[("FastAPI backend")]
  RP <-->|REST| BE
```

**The dependency rule: arrows only point inwards.**

| Layer | Contains | May import |
|---|---|---|
| `domain/` | Entities, `ReplyEvent`, pure business rules (`conversationRules.ts`), **ports** (interfaces) | nothing (no React, no Expo, no libraries) |
| `application/` | One class per use case (`SendMessage`, `CancelReply`, `RetryReply`, `SyncReplyStream`, …) | `domain` |
| `data/` | Adapters that implement ports: `WebSocketChatGateway`, `CharacterRepositoryImpl`, `ConversationRepositoryImpl`, `HttpClient`, DTO mappers | `domain` |
| `presentation/` | Screens, components, hooks, the Zustand store (implements `ChatStateStore`), TanStack Query client | `domain`, `application` (via the container) |
| `di/` | The **composition root**: the only file that knows every concrete class | everything |
| `app/` | Expo Router routes: one-line wrappers around screens | `presentation` |

This isn't only a convention: **[`eslint.config.js`](mobile/eslint.config.js) fails the build** if, say, a use case imports React or a screen imports a repository directly. It checks both `@/` alias imports and relative imports.

What it buys:
- **Testability:** use cases are tested through the real composition root with fakes for the ports ([`chatFlow.test.ts`](mobile/src/__tests__/application/chatFlow.test.ts)). No mocking library, no React, no network.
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

Zustand sits behind the domain's `ChatStateStore` port, so use cases never import it. The store is created per container rather than as a module global, so every test gets an isolated instance.

### Why not Redux Toolkit?
RTK + RTK Query would also work. Here, TanStack Query + Zustand covers the same ground with less boilerplate. Pure domain rules (`applyReplyEvent`) already give the testable, reducer-style updates RTK is known for, and they run in a framework-free layer.

## Real-time design

### Wire protocol

The protocol is defined in [`backend/app/chat/protocol.py`](backend/app/chat/protocol.py) and mirrored as a TypeScript discriminated union in [`mobile/src/data/realtime/protocol.ts`](mobile/src/data/realtime/protocol.ts).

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
  domain/          entities/ · rules/conversationRules.ts · ports.ts · errors.ts
  application/     usecases/ (one class per use case) · PendingReplies.ts
  data/            realtime/ (RealtimeClient, WebSocketChatGateway, protocol) · remote/ · local/ · repositories/ · mappers/
  presentation/    screens/ · components/ · hooks/ · state/ (Zustand store, TanStack Query client) · theme/
  di/              container.ts (composition root) · ContainerContext.tsx
  app/             Expo Router routes (thin)
  __tests__/       domain/ · application/ · data/ · support/fakes.ts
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
