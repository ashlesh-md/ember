import { Analytics, AnalyticsEvent } from '@/shared/domain/analytics';

import { ConversationMap } from '../../domain/Conversation';
import { ConnectionState, ReplyEvent, ReplyOptions, ReplyRequest } from '../../domain/ReplyEvent';
import { ChatGateway, ConversationRepository, FeedbackGateway } from '../../domain/ports';
import { SpeechInput, SpeechListener, SpeechOptions, SpeechPermission } from '../../domain/speech';

/** Test doubles for the chat ports. Because every layer depends on interfaces, no mocking library is needed. */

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

/** Records ratings and reports instead of sending them. */
export class FakeFeedbackGateway implements FeedbackGateway {
  readonly ratings: Parameters<FeedbackGateway['rate']>[0][] = [];
  readonly reports: Parameters<FeedbackGateway['report']>[0][] = [];
  fail = false;
  async rate(input: Parameters<FeedbackGateway['rate']>[0]): Promise<void> {
    if (this.fail) throw new Error('offline');
    this.ratings.push(input);
  }
  async report(input: Parameters<FeedbackGateway['report']>[0]): Promise<void> {
    if (this.fail) throw new Error('offline');
    this.reports.push(input);
  }
}

export class RecordingAnalytics implements Analytics {
  readonly events: AnalyticsEvent[] = [];
  track(event: AnalyticsEvent): void {
    this.events.push(event);
  }
}

/** The ports most tests don't care about, with recording fakes. */
export function extraDeps(options: ReplyOptions = { romance: true, country: 'IN', deviceId: 'device-test-1' }) {
  return {
    feedback: new FakeFeedbackGateway(),
    speech: new FakeSpeechInput(),
    analytics: new RecordingAnalytics(),
    options: { current: () => options },
  };
}

/** A recogniser the test talks through: `say` delivers a transcript, `end` finishes the session. */
export class FakeSpeechInput implements SpeechInput {
  permission: SpeechPermission = 'granted';
  readonly sessions: { options: SpeechOptions; listener: SpeechListener; stopped: boolean; aborted: boolean }[] = [];

  isAvailable() {
    return this.permission !== 'unavailable';
  }

  async requestPermission() {
    return this.permission;
  }

  start(options: SpeechOptions, listener: SpeechListener) {
    const session = { options, listener, stopped: false, aborted: false };
    this.sessions.push(session);
    return {
      stop: () => {
        session.stopped = true;
      },
      abort: () => {
        session.aborted = true;
      },
    };
  }

  get current() {
    const last = this.sessions[this.sessions.length - 1];
    return last && !last.aborted ? last : undefined;
  }

  /** How many sessions are open (started and not aborted). */
  get open() {
    return this.sessions.filter((s) => !s.aborted).length;
  }

  say(text: string, final = false) {
    this.current?.listener.onTranscript(text, final);
  }

  end() {
    const session = this.current;
    if (!session) return;
    session.aborted = true;
    session.listener.onEnd();
  }
}
