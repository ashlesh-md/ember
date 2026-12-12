import { ExpoSpeechInput, RecognitionModule, recognitionOptions, toSpeechError } from '../data/ExpoSpeechInput';
import { SpeechListener } from '../domain/speech';

type Handler = (event: unknown) => void;

/** A stand-in for the native module: tests emit its events by name. */
function fakeNative() {
  const handlers = new Map<string, Set<Handler>>();
  const native = {
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
    isRecognitionAvailable: jest.fn(() => true),
    requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
    addListener: jest.fn((name: string, fn: Handler) => {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name)!.add(fn);
      return { remove: () => handlers.get(name)!.delete(fn) };
    }),
  };
  const emit = (name: string, event: unknown = null) => [...(handlers.get(name) ?? [])].forEach((fn) => fn(event));
  const listenerCount = () => [...handlers.values()].reduce((n, s) => n + s.size, 0);
  return { native, emit, listenerCount, input: new ExpoSpeechInput(native as unknown as RecognitionModule) };
}

const recorder = () => {
  const log: string[] = [];
  const listener: SpeechListener = {
    onTranscript: (t, final) => log.push(`${final ? 'final' : 'partial'}:${t}`),
    onError: (e) => log.push(`error:${e}`),
    onEnd: () => log.push('end'),
  };
  return { log, listener };
};

describe('ExpoSpeechInput', () => {
  it('streams transcripts once the recogniser has started, and cleans up on end', () => {
    const { native, emit, listenerCount, input } = fakeNative();
    const { log, listener } = recorder();
    input.start({ lang: 'en-US', continuous: false }, listener);
    expect(native.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-US', interimResults: true, continuous: false }));

    emit('result', { isFinal: false, results: [{ transcript: 'too early' }] }); // before start: ignored
    emit('start');
    emit('result', { isFinal: false, results: [{ transcript: 'hello' }] });
    emit('result', { isFinal: true, results: [{ transcript: 'hello there' }] });
    emit('result', { isFinal: false, results: [] });
    emit('error', { error: 'no-speech', message: '' });
    emit('end');
    emit('end');
    expect(log).toEqual(['partial:hello', 'final:hello there', 'partial:', 'error:no-speech', 'end']);
    expect(listenerCount()).toBe(0);
  });

  it('stops and aborts; an aborted session hears nothing more', () => {
    const { native, emit, listenerCount, input } = fakeNative();
    const { log, listener } = recorder();
    const session = input.start({ lang: 'en-US', continuous: true }, listener);
    emit('start');
    session.stop();
    expect(native.stop).toHaveBeenCalledTimes(1);
    session.abort();
    session.abort();
    session.stop();
    expect(native.abort).toHaveBeenCalledTimes(1);
    expect(native.stop).toHaveBeenCalledTimes(1);
    emit('result', { isFinal: true, results: [{ transcript: 'late' }] });
    expect(log).toEqual([]);
    expect(listenerCount()).toBe(0);
  });

  it('starting a new session aborts the previous one, so its late end is ignored', () => {
    const { native, emit, input } = fakeNative();
    const first = recorder();
    const second = recorder();
    input.start({ lang: 'en-US', continuous: true }, first.listener);
    emit('start');
    input.start({ lang: 'en-US', continuous: true }, second.listener);
    expect(native.abort).toHaveBeenCalledTimes(1);
    emit('end'); // the first session's end arrives before the second starts
    expect(second.log).toEqual([]);
    emit('start');
    emit('end');
    expect(first.log).toEqual([]);
    expect(second.log).toEqual(['end']);
  });

  it('reports a recogniser that throws on start', () => {
    const { native, input } = fakeNative();
    native.start.mockImplementation(() => {
      throw new Error('no recogniser');
    });
    const { log, listener } = recorder();
    input.start({ lang: 'xx', continuous: false }, listener);
    expect(log).toEqual(['error:unavailable', 'end']);
  });

  it('asks for permission only when a recogniser exists', async () => {
    const { native, input } = fakeNative();
    await expect(input.requestPermission()).resolves.toBe('granted');
    native.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await expect(input.requestPermission()).resolves.toBe('denied');
    native.requestPermissionsAsync.mockRejectedValueOnce(new Error('boom'));
    await expect(input.requestPermission()).resolves.toBe('denied');
    native.isRecognitionAvailable.mockReturnValue(false);
    await expect(input.requestPermission()).resolves.toBe('unavailable');
    native.isRecognitionAvailable.mockImplementation(() => {
      throw new Error('no module');
    });
    expect(input.isAvailable()).toBe(false);
  });

  it('uses echo cancellation and the voice-chat audio mode only in conversation mode', () => {
    expect(recognitionOptions({ lang: 'en-US', continuous: true })).toMatchObject({
      iosVoiceProcessingEnabled: true,
      iosTaskHint: 'confirmation',
      iosCategory: { category: 'playAndRecord', mode: 'voiceChat' },
    });
    expect(recognitionOptions({ lang: 'hi-IN', continuous: false })).toMatchObject({
      iosVoiceProcessingEnabled: false,
      iosTaskHint: 'dictation',
      iosCategory: { mode: 'measurement' },
    });
  });

  it('maps native error codes to the port errors', () => {
    expect(toSpeechError('service-not-allowed')).toBe('not-allowed');
    expect(toSpeechError('not-allowed')).toBe('not-allowed');
    expect(toSpeechError('speech-timeout')).toBe('no-speech');
    expect(toSpeechError('aborted')).toBe('no-speech');
    expect(toSpeechError('no-speech')).toBe('no-speech');
    expect(toSpeechError('audio-capture')).toBe('interrupted');
    expect(toSpeechError('busy')).toBe('interrupted');
    expect(toSpeechError('interrupted')).toBe('interrupted');
    expect(toSpeechError('network')).toBe('unavailable');
    expect(toSpeechError('language-not-supported')).toBe('unavailable');
  });
});
