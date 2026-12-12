import { ConversationLoop } from '../application/ConversationLoop';
import {
  ConversationEvent,
  ConversationState,
  initialConversation,
  MAX_EMPTY_LISTENS,
  SILENCE_MS,
  step,
} from '../application/conversationMode';
import { isMeaningful, recognitionLocale } from '../domain/speech';
import { FakeSpeechInput } from './support/fakes';

const run = (events: ConversationEvent[], from: ConversationState = initialConversation) =>
  events.reduce<{ state: ConversationState; effects: string[] }>(
    (acc, e) => {
      const r = step(acc.state, e);
      return { state: r.state, effects: [...acc.effects, ...r.effects.map((x) => (x.type === 'send' ? `send:${x.text}` : x.type))] };
    },
    { state: from, effects: [] },
  );

describe('conversation mode state machine', () => {
  it('runs the full loop: listen, send on silence, speak, listen again', () => {
    const r = run([
      { type: 'open' },
      { type: 'heard', text: 'tell me' },
      { type: 'heard', text: 'tell me a joke ' },
      { type: 'silence' },
      { type: 'replyStarted' },
      { type: 'replyFinished' },
    ]);
    expect(r.effects).toEqual(['listen', 'stopListening', 'send:tell me a joke', 'listen', 'listen']);
    expect(r.state).toEqual({ phase: 'listening', transcript: '', emptyListens: 0 });
  });

  it('ignores noise: transcripts under two characters are never sent', () => {
    const r = run([{ type: 'open' }, { type: 'heard', text: 'a' }, { type: 'silence' }]);
    expect(r.state.phase).toBe('listening');
    expect(r.effects).toEqual(['listen']);
    expect(isMeaningful(' a ')).toBe(false);
  });

  it('restarts the recogniser when it ends quietly, then pauses after repeated silence', () => {
    let r = run([{ type: 'open' }, { type: 'listenEnded' }]);
    expect(r.effects).toEqual(['listen', 'listen']);
    expect(r.state.emptyListens).toBe(1);
    r = run(Array.from({ length: MAX_EMPTY_LISTENS - 1 }, () => ({ type: 'listenEnded' }) as const), r.state);
    expect(r.state).toMatchObject({ phase: 'paused', notice: 'quiet' });
  });

  it('sends when the recogniser ends after the user spoke', () => {
    const r = run([{ type: 'open' }, { type: 'heard', text: 'hi there' }, { type: 'listenEnded' }]);
    expect(r.state).toMatchObject({ phase: 'thinking', transcript: 'hi there' });
  });

  it('barges in when the user says two words over the reply (FR-5.3)', () => {
    const speaking = run([{ type: 'open' }, { type: 'heard', text: 'hello' }, { type: 'silence' }, { type: 'replyStarted' }]).state;
    expect(run([{ type: 'heard', text: 'hmm' }], speaking).state.phase).toBe('speaking');

    const r = run([{ type: 'heard', text: 'wait stop' }], speaking);
    expect(r.state).toMatchObject({ phase: 'listening', transcript: 'wait stop' });
    expect(r.effects).toEqual(['stopSpeaking', 'cancelReply']);
  });

  it('tap interrupts a reply, sends what was said, or pauses and resumes', () => {
    const thinking = run([{ type: 'open' }, { type: 'heard', text: 'hello' }, { type: 'silence' }]).state;
    expect(run([{ type: 'tap' }], thinking).effects).toEqual(['cancelReply', 'listen']);
    expect(run([{ type: 'replyFinished' }], thinking).state.phase).toBe('listening');

    const speaking = run([{ type: 'replyStarted' }], thinking).state;
    expect(run([{ type: 'tap' }], speaking).effects).toEqual(['stopSpeaking', 'cancelReply', 'listen']);
    expect(run([{ type: 'listenEnded' }], speaking)).toEqual({ state: speaking, effects: ['listen'] });

    const listening = run([{ type: 'open' }]).state;
    expect(run([{ type: 'heard', text: 'go on' }, { type: 'tap' }], listening).effects).toEqual(['stopListening', 'send:go on']);
    const paused = run([{ type: 'tap' }], listening);
    expect(paused.state.phase).toBe('paused');
    expect(run([{ type: 'tap' }], paused.state)).toEqual({ state: { phase: 'listening', transcript: '', emptyListens: 0 }, effects: ['listen'] });
  });

  it('pauses on interruptions (a call, the app in the background) from every active phase', () => {
    const listening = run([{ type: 'open' }]).state;
    const thinking = run([{ type: 'heard', text: 'hello' }, { type: 'silence' }], listening).state;
    const speaking = run([{ type: 'replyStarted' }], thinking).state;
    expect(run([{ type: 'interrupted' }], listening).effects).toEqual(['stopListening']);
    expect(run([{ type: 'interrupted' }], thinking).effects).toEqual(['cancelReply']);
    expect(run([{ type: 'interrupted' }], speaking).effects).toEqual(['stopListening', 'stopSpeaking', 'cancelReply']);
    for (const s of [listening, thinking, speaking]) {
      expect(run([{ type: 'interrupted' }], s).state).toMatchObject({ phase: 'paused', notice: 'interrupted' });
    }
  });

  it('closes from anywhere and reports failures', () => {
    const speaking = run([{ type: 'open' }, { type: 'heard', text: 'hello' }, { type: 'silence' }, { type: 'replyStarted' }]).state;
    expect(run([{ type: 'close' }], speaking)).toEqual({ state: initialConversation, effects: ['stopListening', 'stopSpeaking'] });
    expect(run([{ type: 'close' }])).toEqual({ state: initialConversation, effects: [] });
    expect(run([{ type: 'failed', reason: 'no-permission' }]).state).toMatchObject({ phase: 'idle', notice: 'no-permission' });
  });

  it('ignores events that do not apply to the current phase', () => {
    const ignored: ConversationEvent[] = [{ type: 'heard', text: 'hello there' }, { type: 'silence' }, { type: 'replyStarted' }];
    expect(run(ignored).state).toBe(initialConversation);
    const thinking = run([{ type: 'open' }, { type: 'heard', text: 'hello' }, { type: 'silence' }]).state;
    expect(run([{ type: 'heard', text: 'more words here' }], thinking).state).toBe(thinking);
    const speaking = run([{ type: 'replyStarted' }], thinking).state;
    expect(run([{ type: 'silence' }], speaking).state).toBe(speaking);
    const listening = run([{ type: 'open' }]).state;
    expect(run([{ type: 'replyFinished' }], listening).state).toBe(listening);
    const paused = run([{ type: 'interrupted' }], listening).state;
    expect(run([{ type: 'heard', text: 'hi there' }], paused).state).toBe(paused);
  });
});

describe('ConversationLoop', () => {
  let now = 1000;
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  const fakeTimers = {
    set: (fn: () => void) => {
      timers.set(++nextTimer, fn);
      return nextTimer;
    },
    clear: (h: unknown) => timers.delete(h as number),
  };
  const fireSilence = () => [...timers.entries()].forEach(([h, fn]) => (timers.delete(h), fn()));

  function setup() {
    const speech = new FakeSpeechInput();
    const sent: string[] = [];
    const calls: string[] = [];
    const loop = new ConversationLoop({
      speech,
      lang: 'en-US',
      send: (t) => sent.push(t),
      cancelReply: () => calls.push('cancel'),
      stopSpeaking: () => calls.push('stopSpeaking'),
      clock: { now: () => now },
      timers: fakeTimers,
    });
    return { speech, sent, calls, loop };
  }

  beforeEach(() => {
    timers.clear();
    now = 1000;
  });

  it('asks for the microphone, listens continuously and sends after the silence timer', async () => {
    const { speech, sent, loop } = setup();
    const seen: string[] = [];
    const off = loop.subscribe(() => seen.push(loop.getState().phase));
    await loop.open();
    expect(speech.current?.options).toEqual({ lang: 'en-US', continuous: true });
    speech.say('how are');
    speech.say('how are you');
    expect(timers.size).toBe(1); // each new word restarts the timer
    expect(SILENCE_MS).toBe(1200);
    fireSilence();
    expect(sent).toEqual(['how are you']);
    expect(speech.open).toBe(0);
    expect(seen).toEqual(['listening', 'listening', 'listening', 'thinking']);
    off();
  });

  it('follows the reply: speaking when the voice starts, listening once it is over', async () => {
    const { speech, loop } = setup();
    await loop.open();
    speech.say('tell me more');
    fireSilence();
    loop.observe({ speaking: false, reply: { createdAt: 500, finished: true } }); // the previous reply: ignored
    expect(loop.getState().phase).toBe('thinking');
    loop.observe({ speaking: true, reply: { createdAt: 1000, finished: false } });
    expect(loop.getState().phase).toBe('speaking');
    expect(speech.open).toBe(1); // listening for barge-in
    loop.observe({ speaking: false, reply: { createdAt: 1000, finished: false } }); // a gap between sentences
    expect(loop.getState().phase).toBe('speaking');
    loop.observe({ speaking: false, reply: { createdAt: 1000, finished: true } });
    expect(loop.getState().phase).toBe('listening');
    expect(speech.sessions).toHaveLength(3);
    expect(speech.open).toBe(1);
  });

  it('goes back to listening when a reply ends without being spoken', async () => {
    const { speech, loop } = setup();
    await loop.open();
    speech.say('hello');
    fireSilence();
    loop.observe({ speaking: false, reply: { createdAt: 1001, finished: true } });
    expect(loop.getState().phase).toBe('listening');
  });

  it('barges in and stops the voice and the reply', async () => {
    const { speech, calls, loop } = setup();
    await loop.open();
    speech.say('hello');
    fireSilence();
    loop.observe({ speaking: true });
    speech.say('no wait');
    expect(calls).toEqual(['stopSpeaking', 'cancel']);
    expect(loop.getState()).toMatchObject({ phase: 'listening', transcript: 'no wait' });
    expect(timers.size).toBe(1);
  });

  it('handles recogniser errors and endings', async () => {
    const { speech, loop } = setup();
    await loop.open();
    speech.current?.listener.onError('no-speech');
    speech.end();
    expect(loop.getState()).toMatchObject({ phase: 'listening', emptyListens: 1 });
    expect(speech.open).toBe(1);

    speech.current?.listener.onError('interrupted');
    expect(loop.getState()).toMatchObject({ phase: 'paused', notice: 'interrupted' });
    loop.tap();
    speech.current?.listener.onError('unavailable');
    expect(loop.getState()).toMatchObject({ phase: 'idle', notice: 'unavailable' });
    await loop.open();
    speech.current?.listener.onError('not-allowed');
    expect(loop.getState()).toMatchObject({ phase: 'idle', notice: 'no-permission' });
  });

  it('ignores callbacks from sessions it already left', async () => {
    const { speech, sent, loop } = setup();
    await loop.open();
    const old = speech.sessions[0]!;
    loop.tap(); // pause
    old.listener.onTranscript('late words', true);
    old.listener.onError('interrupted');
    old.listener.onEnd();
    expect(loop.getState().phase).toBe('paused');
    expect(sent).toEqual([]);
  });

  it('copes with a recogniser that fails before start() returns', async () => {
    const { speech, loop } = setup();
    speech.start = (options, listener) => {
      listener.onError('unavailable');
      listener.onEnd();
      return { stop: () => undefined, abort: () => undefined };
    };
    await loop.open();
    expect(loop.getState()).toMatchObject({ phase: 'idle', notice: 'unavailable' });
  });

  it('reports a refused or missing microphone without listening', async () => {
    const { speech, loop } = setup();
    speech.permission = 'denied';
    await loop.open();
    expect(loop.getState()).toMatchObject({ phase: 'idle', notice: 'no-permission' });
    speech.permission = 'unavailable';
    await loop.open();
    expect(loop.getState().notice).toBe('unavailable');
    expect(speech.sessions).toHaveLength(0);
  });

  it('closes and interrupts on request', async () => {
    const { speech, calls, loop } = setup();
    await loop.open();
    loop.interrupt();
    expect(loop.getState().phase).toBe('paused');
    loop.tap();
    loop.close();
    expect(loop.getState()).toBe(initialConversation);
    expect(calls).toEqual(['stopSpeaking']);
    expect(speech.open).toBe(0);
  });

  it('uses real timers by default', async () => {
    jest.useFakeTimers();
    const speech = new FakeSpeechInput();
    const sent: string[] = [];
    const loop = new ConversationLoop({
      speech,
      lang: 'en-US',
      send: (t) => sent.push(t),
      cancelReply: jest.fn(),
      stopSpeaking: jest.fn(),
      clock: { now: () => 0 },
    });
    await loop.open();
    speech.say('good night');
    speech.say('good night Luna');
    jest.advanceTimersByTime(SILENCE_MS);
    expect(sent).toEqual(['good night Luna']);
    jest.useRealTimers();
  });
});

describe('recognition locale', () => {
  it('maps persona languages to recogniser locales', () => {
    expect(recognitionLocale('en')).toBe('en-US');
    expect(recognitionLocale('hi')).toBe('hi-IN');
    expect(recognitionLocale('en-GB')).toBe('en-GB');
    expect(recognitionLocale('fr')).toBe('fr');
  });
});
