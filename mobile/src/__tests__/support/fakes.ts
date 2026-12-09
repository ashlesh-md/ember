import { ConversationMap } from '@/domain/entities/Conversation';
import { ConnectionState, ReplyEvent, ReplyRequest } from '@/domain/entities/ReplyEvent';
import { ChatGateway, Clock, ConversationRepository, IdGenerator } from '@/domain/ports';
import { KeyValueStorage } from '@/data/local/KeyValueStorage';

/** Test doubles for the ports. Because every layer depends on interfaces, no mocking library is needed. */

export class FakeChatGateway implements ChatGateway {
  connected = false;
  accept = true;
  readonly requests: ReplyRequest[] = [];
  readonly cancelled: string[] = [];
  private eventListeners = new Set<(e: ReplyEvent) => void>();
  private stateListeners = new Set<(s: ConnectionState) => void>();

  connect() {
    this.connected = true;
    this.setState('open');
  }
  disconnect() {
    this.connected = false;
    this.setState('closed');
  }
  requestReply(request: ReplyRequest) {
    if (!this.accept) return false;
    this.requests.push(request);
    return true;
  }
  cancelReply(requestId: string) {
    this.cancelled.push(requestId);
  }
  onEvent(l: (e: ReplyEvent) => void) {
    this.eventListeners.add(l);
    return () => this.eventListeners.delete(l);
  }
  onConnectionChange(l: (s: ConnectionState) => void) {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }

  // --- test helpers
  emit(event: ReplyEvent) {
    this.eventListeners.forEach((l) => l(event));
  }
  setState(state: ConnectionState) {
    this.stateListeners.forEach((l) => l(state));
  }
  get lastRequest(): ReplyRequest {
    const r = this.requests[this.requests.length - 1];
    if (!r) throw new Error('no requests');
    return r;
  }
  /** Stream a whole reply for the latest request. */
  streamReply(words: string[]) {
    const { requestId } = this.lastRequest;
    this.emit({ kind: 'started', requestId });
    words.forEach((text, seq) => this.emit({ kind: 'delta', requestId, seq, text }));
    this.emit({ kind: 'completed', requestId, stopReason: 'end_turn' });
  }
}

export class InMemoryConversationRepository implements ConversationRepository {
  saved: ConversationMap = {};
  saves = 0;
  constructor(private initial: ConversationMap = {}) {}
  async loadAll() {
    return this.initial;
  }
  saveAll(c: ConversationMap) {
    this.saved = c;
    this.saves++;
  }
  async flush() {}
}

export class InMemoryKeyValueStorage implements KeyValueStorage {
  readonly data = new Map<string, string>();
  async getJson<T>(key: string): Promise<T | null> {
    const raw = this.data.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
  async setJson(key: string, value: unknown): Promise<void> {
    this.data.set(key, JSON.stringify(value));
  }
}

export function sequentialIds(): IdGenerator {
  let n = 0;
  return { next: (prefix) => `${prefix}${++n}` };
}

export const fixedClock = (t = 1_000): Clock => ({ now: () => t });
