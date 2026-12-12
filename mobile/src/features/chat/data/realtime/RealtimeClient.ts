import { ConnectionState } from '../../domain/ReplyEvent';

import { backoffDelay } from './backoff';
import { ClientFrame, parseServerFrame, ServerFrame } from './protocol';

export type { ConnectionState };

/** The subset of the WebSocket API we use, so tests can inject a fake. */
export interface SocketLike {
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  send(data: string): void;
  close(): void;
}

export interface RealtimeClientOptions {
  url: string;
  createSocket?: (url: string) => SocketLike;
  /** Send a ping when the socket has been quiet this long. */
  heartbeatMs?: number;
  /** Consider the socket dead if nothing arrives this long after a ping. */
  pongTimeoutMs?: number;
  /** Frames queued while offline are flushed on reconnect, up to this many. */
  maxOutbox?: number;
}

type Listener<T> = (value: T) => void;
const OPEN = 1;

/**
 * Resilient WebSocket client.
 *
 * - explicit connection state machine, observable by the UI
 * - automatic reconnect with exponential backoff + jitter
 * - heartbeat detects half-open sockets (common on mobile networks, where the
 *   OS never reports the close)
 * - bounded outbox: messages sent while reconnecting are delivered on reconnect
 * - Observer pattern for frames/state so features stay decoupled from transport
 */
export class RealtimeClient {
  private socket: SocketLike | null = null;
  private state: ConnectionState = 'idle';
  private attempt = 0;
  private shouldRun = false;
  private outbox: ClientFrame[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly frameListeners = new Set<Listener<ServerFrame>>();
  private readonly stateListeners = new Set<Listener<ConnectionState>>();
  private readonly opts: Required<RealtimeClientOptions>;

  constructor(options: RealtimeClientOptions) {
    this.opts = {
      createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
      heartbeatMs: 20_000,
      pongTimeoutMs: 8_000,
      maxOutbox: 20,
      ...options,
    };
  }

  get connectionState(): ConnectionState {
    return this.state;
  }

  connect(): void {
    this.shouldRun = true;
    if (this.socket || this.reconnectTimer) return;
    this.open();
  }

  /**
   * Close for good (e.g. app backgrounded). Call connect() to resume.
   * Queued frames are dropped: the replies they asked for are failed by the
   * app at this point, so sending them later would only waste generations.
   */
  disconnect(): void {
    this.shouldRun = false;
    this.outbox = [];
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      this.detach(socket);
      socket.close();
    }
    this.setState('closed');
  }

  /**
   * Send now if connected, otherwise queue for the next connection.
   * Returns true if the frame was sent or queued.
   */
  send(frame: ClientFrame): boolean {
    if (this.socket?.readyState === OPEN) {
      this.socket.send(JSON.stringify(frame));
      return true;
    }
    if (frame.type === 'ping') return false;
    if (this.outbox.length >= this.opts.maxOutbox) return false;
    this.outbox.push(frame);
    return true;
  }

  /** Remove a queued frame that has not been sent yet (e.g. user cancelled). */
  dropQueued(predicate: (frame: ClientFrame) => boolean): void {
    this.outbox = this.outbox.filter((f) => !predicate(f));
  }

  onFrame(listener: Listener<ServerFrame>): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onStateChange(listener: Listener<ConnectionState>): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  // --- internals -----------------------------------------------------------

  private open(): void {
    this.setState(this.attempt === 0 ? 'connecting' : 'reconnecting');
    let socket: SocketLike;
    try {
      socket = this.opts.createSocket(this.opts.url);
    } catch {
      // e.g. a malformed URL or a platform that refuses the connection outright:
      // treat it like a dropped connection and back off, never throw to the caller.
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      this.attempt = 0;
      this.setState('open');
      this.flushOutbox();
      this.scheduleHeartbeat();
    };
    socket.onmessage = (ev) => {
      this.scheduleHeartbeat(); // any traffic proves the socket is alive
      const frame = parseServerFrame(ev.data);
      if (frame) this.frameListeners.forEach((l) => l(frame));
    };
    socket.onerror = () => {
      // onclose always follows; reconnect is handled there.
    };
    socket.onclose = () => this.handleClose(socket);
  }

  private handleClose(socket: SocketLike): void {
    if (socket !== this.socket) return; // stale socket
    this.detach(socket);
    this.socket = null;
    this.clearTimers();
    if (!this.shouldRun) {
      this.setState('closed');
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    this.setState('reconnecting');
    const delay = backoffDelay(this.attempt++);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldRun) this.open();
    }, delay);
  }

  private flushOutbox(): void {
    const pending = this.outbox;
    this.outbox = [];
    pending.forEach((f) => this.send(f));
  }

  private scheduleHeartbeat(): void {
    if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = null;
    this.heartbeatTimer = setTimeout(() => {
      this.send({ type: 'ping' });
      this.pongTimer = setTimeout(() => {
        // Half-open socket: force close so the reconnect path runs.
        const s = this.socket;
        if (s) {
          s.close();
          this.handleClose(s);
        }
      }, this.opts.pongTimeoutMs);
    }, this.opts.heartbeatMs);
  }

  private clearTimers(): void {
    [this.reconnectTimer, this.heartbeatTimer, this.pongTimer].forEach((t) => t && clearTimeout(t));
    this.reconnectTimer = this.heartbeatTimer = this.pongTimer = null;
  }

  private detach(socket: SocketLike): void {
    socket.onopen = socket.onclose = socket.onerror = null;
    socket.onmessage = null;
  }

  private setState(next: ConnectionState): void {
    if (next === this.state) return;
    this.state = next;
    this.stateListeners.forEach((l) => l(next));
  }
}
