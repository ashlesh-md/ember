# Ember: real-time AI character chat (React Native + Python)

Ember is a mobile app where you chat with AI characters, each with its own personality. Replies **stream in token by token over a WebSocket**, the app **survives flaky mobile networks**, and the backend **scales horizontally** because it keeps no conversation state.

| | |
|---|---|
| **Mobile** | React Native 0.88 · Expo SDK 58 · Expo Router · TypeScript (strict) · Zustand · FlashList v2 |
| **Backend** | Python · FastAPI · WebSockets · Anthropic Claude (streaming) |
| **Quality** | Jest (mobile) + Pytest (backend) · GitHub Actions CI · typed wire protocol on both ends |

> It runs **without an API key**: the backend ships with a mock model that streams in-character replies, so you can try the whole app in two minutes.

---

## Features

- **Streaming replies** with a live cursor, a "typing…" status, and a **Stop** button that cancels generation on the server.
- **Resilient connection**: auto-reconnect with exponential backoff and jitter, heartbeat detection of half-open sockets, and an offline outbox. A message sent while offline is delivered automatically once the connection is back.
- **Graceful failure**: dropped connections and rate limits become inline errors with a **Retry** button, never a frozen bubble.
- **Offline-first**: conversations persist on device (debounced writes); the character catalog uses stale-while-revalidate caching.
- **Voice mode** (multimodal output): finished replies can be read aloud with on-device text-to-speech.
- **Lifecycle-aware**: the socket closes when the app is backgrounded (saves battery and server connections) and reopens on foreground.
- **Accessibility**: roles, labels and live regions on interactive elements; haptic feedback on send.

## Architecture

```mermaid
flowchart LR
  subgraph Mobile["React Native app"]
    UI["Screens<br/>(Expo Router)"] -->|intents| CS["ChatService<br/>(mediator)"]
    CS -->|pure transitions| R["conversationReducer"]
    R --> ST["Zustand store"]
    ST -->|fine-grained selectors| UI
    ST -.debounced.-> DISK[("AsyncStorage")]
    CS <--> RC["RealtimeClient<br/>backoff · heartbeat · outbox"]
  end
  RC <-->|"WebSocket<br/>JSON frames"| WS
  subgraph Backend["FastAPI (stateless)"]
    WS["ChatSession<br/>per connection"] --> RL["Token bucket"]
    WS --> H["History builder"]
    WS --> P{{"LLMProvider<br/>(strategy)"}}
    P --> A["Claude (streaming)"]
    P --> M["Mock"]
  end
```

### The wire protocol

The protocol is defined in [`backend/app/chat/protocol.py`](backend/app/chat/protocol.py) and mirrored as a TypeScript discriminated union in [`mobile/src/core/realtime/protocol.ts`](mobile/src/core/realtime/protocol.ts).

```
client → server   chat.send {request_id, character_id, messages[]} · chat.cancel {request_id} · ping
server → client   chat.started · chat.delta {seq, text} · chat.completed {stop_reason} · chat.error {code, retryable} · pong
```

### Key design decisions

| Decision | Why |
|---|---|
| **Stateless server; the client sends recent history** with each request | Any instance can serve any socket, so the server scales horizontally behind a plain load balancer with no sticky sessions or shared session store. The server re-validates and caps history, so the client can't inflate cost. |
| **Server coalesces token deltas** into about 25 frames per second, but sends the first token immediately | Time to first token is what users feel. After that, fewer, larger frames mean fewer JS-bridge crossings and re-renders on low-end Android phones. |
| **Sequence numbers on deltas**; the reducer drops duplicates and late frames | Safe across retries and reconnects, and nothing is appended after a cancel. |
| **Pure reducer + thin service + store** | All chat logic is plain functions, unit-tested with no React and no network. The UI only expresses intent (`send`, `cancel`, `retry`). |
| **Only the streaming bubble re-renders** | The reducer replaces just the changed message object; `MessageBubble` is memoised; screens subscribe with narrow selectors. |
| **FlashList v2** with `startRenderingFromBottom` | Recycled cells keep long chats smooth, and the chat-style bottom anchoring needs no `inverted` hacks. |
| **`LLMProvider` interface (Strategy) + factory** | Swap Claude, a mock, or a self-hosted model without touching the chat pipeline. The mock also lets CI test the real WebSocket path. |
| **Per-connection token bucket + concurrency cap** | Protects model spend and keeps one client from starving others. In a multi-instance deployment it moves to Redis, keyed by user. |

### Project structure

```
mobile/src/
  app/                      # routes (Expo Router): character list, chat/[characterId]
  core/
    realtime/               # RealtimeClient, backoff, protocol types
    api/  storage/  config.ts
  features/
    characters/             # catalog store (stale-while-revalidate) + CharacterCard
    chat/                   # model, conversationReducer, chatStore, ChatService, components, voice
  ui/                       # theme tokens, Avatar, ConnectionBanner
backend/app/
  main.py                   # REST catalog + /v1/chat WebSocket
  chat/                     # protocol, session (streaming, cancel, coalescing), history, rate_limit
  llm/                      # provider interface, Claude provider, mock provider
  characters.py             # personas (system prompts stay server-side)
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

**Tests**

```bash
cd mobile && npm run typecheck && npm test
cd backend && pytest -q
```

## What I'd build next

- **Voice input**: streaming speech-to-text, so a conversation can be fully hands-free.
- **Server-side persistence and sync** (Postgres) with resumable streams: reconnect mid-reply and continue from the last `seq`.
- **Auth** (JWT on the WebSocket handshake) and per-user rate limits in Redis.
- **Observability**: time to first token and stream duration per request, plus client-side Sentry and performance traces.
- **E2E tests** with Maestro for the send, stream, stop and retry flows.

## Built with AI in the loop

I used Claude Code as a pair programmer throughout: scaffolding, checking SDK docs for Expo SDK 58 and FlashList v2, writing tests first for the reducer and the reconnect logic, and driving the app in a browser to verify the streaming, stop, offline and reconnect flows end to end.
