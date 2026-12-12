import { Clock, Unsubscribe } from '@/shared/domain/ports';

import { SpeechInput, SpeechSession } from '../domain/speech';
import {
  ConversationEffect,
  ConversationEvent,
  ConversationState,
  initialConversation,
  SILENCE_MS,
  step,
} from './conversationMode';

export interface ConversationLoopDeps {
  speech: SpeechInput;
  /** BCP 47 locale to listen in. */
  lang: string;
  send(text: string): void;
  cancelReply(): void;
  stopSpeaking(): void;
  clock: Clock;
  timers?: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
}

/** What the chat currently shows for the newest reply, as the loop needs it. */
export interface ReplySignal {
  /** The character's voice is playing right now. */
  speaking: boolean;
  /** The newest assistant message, if any. */
  reply?: { createdAt: number; finished: boolean };
}

const defaultTimers = {
  set: (fn: () => void, ms: number) => setTimeout(fn, ms),
  clear: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Runs conversation mode: feeds microphone, timer and reply signals into the
 * `step` state machine and carries out the effects it returns. Holds no React
 * state; screens read it through `subscribe` and `getState`.
 */
export class ConversationLoop {
  private state: ConversationState = initialConversation;
  private readonly listeners = new Set<() => void>();
  private session: SpeechSession | null = null;
  /** Identifies the listening session whose callbacks still count. */
  private token: object | null = null;
  private silence: unknown = null;
  /** When the current turn was sent: only replies created after it count. */
  private sentAt = Number.POSITIVE_INFINITY;
  private readonly timers;

  constructor(private readonly deps: ConversationLoopDeps) {
    this.timers = deps.timers ?? defaultTimers;
  }

  getState = (): ConversationState => this.state;

  subscribe = (listener: () => void): Unsubscribe => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Start the loop; asks for the microphone first (FR-5.4). */
  async open(): Promise<void> {
    const permission = await this.deps.speech.requestPermission();
    if (permission === 'granted') this.dispatch({ type: 'open' });
    else this.dispatch({ type: 'failed', reason: permission === 'denied' ? 'no-permission' : 'unavailable' });
  }

  close(): void {
    this.dispatch({ type: 'close' });
  }

  tap(): void {
    this.dispatch({ type: 'tap' });
  }

  interrupt(): void {
    this.dispatch({ type: 'interrupted' });
  }

  /** Called whenever the chat's reply or voice state changes. */
  observe({ speaking, reply }: ReplySignal): void {
    const { phase } = this.state;
    if (phase === 'thinking' && speaking) {
      this.dispatch({ type: 'replyStarted' });
      return;
    }
    const answered = reply !== undefined && reply.createdAt >= this.sentAt && reply.finished;
    if ((phase === 'thinking' || phase === 'speaking') && !speaking && answered) this.dispatch({ type: 'replyFinished' });
  }

  private dispatch(event: ConversationEvent): void {
    const { state, effects } = step(this.state, event);
    const changed = state !== this.state;
    this.state = state;
    effects.forEach((e) => this.run(e));
    if (state.phase !== 'listening') this.clearSilence();
    if (changed) this.listeners.forEach((l) => l());
  }

  private run(effect: ConversationEffect): void {
    switch (effect.type) {
      case 'listen':
        this.listen();
        break;
      case 'stopListening':
        this.stopListening();
        break;
      case 'send':
        this.sentAt = this.deps.clock.now();
        this.deps.send(effect.text);
        break;
      case 'stopSpeaking':
        this.deps.stopSpeaking();
        break;
      case 'cancelReply':
        this.deps.cancelReply();
        break;
    }
  }

  private listen(): void {
    this.stopListening();
    // The adapter may call back before start() returns (a recogniser that fails at once), so
    // callbacks check this token rather than the session object.
    const token = {};
    this.token = token;
    const current = () => this.token === token;
    const session = this.deps.speech.start(
      { lang: this.deps.lang, continuous: true },
      {
        onTranscript: (text) => {
          if (!current()) return;
          this.dispatch({ type: 'heard', text });
          if (this.state.phase === 'listening') this.restartSilence();
        },
        onError: (error) => {
          if (!current()) return;
          if (error === 'not-allowed') this.dispatch({ type: 'failed', reason: 'no-permission' });
          else if (error === 'unavailable') this.dispatch({ type: 'failed', reason: 'unavailable' });
          else if (error === 'interrupted') this.dispatch({ type: 'interrupted' });
          // no-speech: the recogniser ends next, which is handled below.
        },
        onEnd: () => {
          if (!current()) return;
          this.token = null;
          this.session = null;
          this.dispatch({ type: 'listenEnded' });
        },
      },
    );
    if (current()) this.session = session;
  }

  private stopListening(): void {
    this.clearSilence();
    const session = this.session;
    this.token = null;
    this.session = null;
    session?.abort();
  }

  private restartSilence(): void {
    this.clearSilence();
    this.silence = this.timers.set(() => {
      this.silence = null;
      this.dispatch({ type: 'silence' });
    }, SILENCE_MS);
  }

  private clearSilence(): void {
    if (this.silence === null) return;
    this.timers.clear(this.silence);
    this.silence = null;
  }
}
