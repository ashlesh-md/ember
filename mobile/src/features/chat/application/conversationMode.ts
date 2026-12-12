import { isMeaningful } from '../domain/speech';

/**
 * Conversation mode (PRD FR-5.2, FR-5.3; TRD TR-25) as a pure state machine:
 *
 *   idle → listening → thinking → speaking → listening → …
 *                 ↘ paused (call, app in background, long silence) ↗
 *
 * `step` never touches the microphone or the speaker: it returns the effects
 * to run, and `ConversationLoop` runs them. That keeps every rule testable
 * without React, timers or audio.
 */
export type ConversationPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused';

/** Why the loop paused or closed, shown to the user. */
export type ConversationNotice = 'quiet' | 'interrupted' | 'no-permission' | 'unavailable';

export interface ConversationState {
  phase: ConversationPhase;
  /** What the user has said in this turn so far. */
  transcript: string;
  /** Listening sessions in a row that heard nothing; too many and the loop pauses. */
  emptyListens: number;
  notice?: ConversationNotice;
}

export type ConversationEvent =
  | { type: 'open' }
  | { type: 'close' }
  /** The whole transcript so far for the current listening session. */
  | { type: 'heard'; text: string }
  /** The user stopped talking for SILENCE_MS. */
  | { type: 'silence' }
  /** The recogniser ended on its own (time limit, no speech). */
  | { type: 'listenEnded' }
  /** The character started reading its reply aloud. */
  | { type: 'replyStarted' }
  /** The reply is over: spoken in full, failed or cancelled. */
  | { type: 'replyFinished' }
  /** The big orb was tapped. */
  | { type: 'tap' }
  /** A call, another app or the app going to the background took the audio. */
  | { type: 'interrupted' }
  | { type: 'failed'; reason: 'no-permission' | 'unavailable' };

export type ConversationEffect =
  | { type: 'listen' }
  | { type: 'stopListening' }
  | { type: 'send'; text: string }
  | { type: 'stopSpeaking' }
  | { type: 'cancelReply' };

/** End of speech: this long without new words sends the turn (FR-5.2). */
export const SILENCE_MS = 1200;
/** Words the user must say over the character before it stops talking: fewer is likely echo or a cough. */
export const BARGE_IN_WORDS = 2;
/** Listening sessions in a row that hear nothing before the loop pauses to save battery. */
export const MAX_EMPTY_LISTENS = 3;

export const initialConversation: ConversationState = { phase: 'idle', transcript: '', emptyListens: 0 };

type Step = { state: ConversationState; effects: ConversationEffect[] };

const LISTEN: ConversationEffect = { type: 'listen' };
const STOP_LISTENING: ConversationEffect = { type: 'stopListening' };
const STOP_SPEAKING: ConversationEffect = { type: 'stopSpeaking' };
const CANCEL_REPLY: ConversationEffect = { type: 'cancelReply' };

const listening = (emptyListens = 0): ConversationState => ({ phase: 'listening', transcript: '', emptyListens });
const unchanged = (state: ConversationState): Step => ({ state, effects: [] });
const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Send what was heard, or keep listening if it was only noise. */
function endTurn(state: ConversationState, recogniserEnded: boolean): Step {
  if (isMeaningful(state.transcript)) {
    return {
      state: { phase: 'thinking', transcript: state.transcript.trim(), emptyListens: 0 },
      effects: [STOP_LISTENING, { type: 'send', text: state.transcript.trim() }],
    };
  }
  if (!recogniserEnded) return unchanged(state); // silence before anything was said: keep waiting
  const emptyListens = state.emptyListens + 1;
  if (emptyListens >= MAX_EMPTY_LISTENS) {
    return { state: { phase: 'paused', transcript: '', emptyListens: 0, notice: 'quiet' }, effects: [] };
  }
  return { state: listening(emptyListens), effects: [LISTEN] };
}

export function step(state: ConversationState, event: ConversationEvent): Step {
  if (event.type === 'close') {
    return state.phase === 'idle' ? unchanged(state) : { state: initialConversation, effects: [STOP_LISTENING, STOP_SPEAKING] };
  }
  if (event.type === 'failed') {
    return { state: { ...initialConversation, notice: event.reason }, effects: [STOP_LISTENING, STOP_SPEAKING] };
  }

  switch (state.phase) {
    case 'idle':
      return event.type === 'open' ? { state: listening(), effects: [LISTEN] } : unchanged(state);

    case 'listening':
      switch (event.type) {
        case 'heard':
          return { state: { ...state, transcript: event.text }, effects: [] };
        case 'silence':
          return endTurn(state, false);
        case 'listenEnded':
          return endTurn(state, true);
        case 'tap':
          // Tap to send now; with nothing said yet, tap pauses.
          return isMeaningful(state.transcript)
            ? endTurn(state, false)
            : { state: { phase: 'paused', transcript: '', emptyListens: 0 }, effects: [STOP_LISTENING] };
        case 'interrupted':
          return { state: { phase: 'paused', transcript: '', emptyListens: 0, notice: 'interrupted' }, effects: [STOP_LISTENING] };
        default:
          return unchanged(state);
      }

    case 'thinking':
      switch (event.type) {
        case 'replyStarted':
          // Keep the microphone open while it talks, so the user can cut in (FR-5.3).
          return { state: { ...state, phase: 'speaking', transcript: '' }, effects: [LISTEN] };
        case 'replyFinished':
          return { state: listening(), effects: [LISTEN] };
        case 'tap':
          return { state: listening(), effects: [CANCEL_REPLY, LISTEN] };
        case 'interrupted':
          return { state: { phase: 'paused', transcript: '', emptyListens: 0, notice: 'interrupted' }, effects: [CANCEL_REPLY] };
        default:
          return unchanged(state);
      }

    case 'speaking':
      switch (event.type) {
        case 'heard':
          // Barge-in: the user talks over the character, so it stops and listens.
          return wordCount(event.text) >= BARGE_IN_WORDS
            ? { state: { phase: 'listening', transcript: event.text, emptyListens: 0 }, effects: [STOP_SPEAKING, CANCEL_REPLY] }
            : unchanged(state);
        case 'replyFinished':
          // A fresh session, so nothing the microphone picked up during the reply leaks into the next turn.
          return { state: listening(), effects: [LISTEN] };
        case 'listenEnded':
          return { state, effects: [LISTEN] };
        case 'tap':
          return { state: listening(), effects: [STOP_SPEAKING, CANCEL_REPLY, LISTEN] };
        case 'interrupted':
          return {
            state: { phase: 'paused', transcript: '', emptyListens: 0, notice: 'interrupted' },
            effects: [STOP_LISTENING, STOP_SPEAKING, CANCEL_REPLY],
          };
        default:
          return unchanged(state);
      }

    case 'paused':
      return event.type === 'tap' || event.type === 'open' ? { state: listening(), effects: [LISTEN] } : unchanged(state);
  }
}
