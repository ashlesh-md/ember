import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import type { ExpoSpeechRecognitionErrorCode, ExpoSpeechRecognitionOptions } from 'expo-speech-recognition';

import { SpeechError, SpeechInput, SpeechListener, SpeechOptions, SpeechPermission, SpeechSession } from '../domain/speech';

/** The parts of the native module this adapter uses (a fake in tests). */
export type RecognitionModule = Pick<
  typeof ExpoSpeechRecognitionModule,
  'start' | 'stop' | 'abort' | 'addListener' | 'requestPermissionsAsync' | 'isRecognitionAvailable'
>;

/**
 * Speech input through the device recogniser (expo-speech-recognition):
 * Apple's Speech framework on iOS, Google's recogniser on Android.
 *
 * The native module is one shared recogniser, so each session keeps its own
 * listeners and ignores events until the recogniser reports that *it* has
 * started: a late `end` from an aborted session can't end the next one.
 */
export class ExpoSpeechInput implements SpeechInput {
  private current: { abort(): void } | null = null;

  constructor(private readonly native: RecognitionModule = ExpoSpeechRecognitionModule) {}

  isAvailable(): boolean {
    try {
      return this.native.isRecognitionAvailable();
    } catch {
      return false;
    }
  }

  async requestPermission(): Promise<SpeechPermission> {
    if (!this.isAvailable()) return 'unavailable';
    try {
      const result = await this.native.requestPermissionsAsync();
      return result.granted ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  start(options: SpeechOptions, listener: SpeechListener): SpeechSession {
    this.current?.abort();

    let started = false;
    let closed = false;
    const subscriptions = [
      this.native.addListener('start', () => {
        started = true;
      }),
      this.native.addListener('result', (e) => {
        if (started && !closed) listener.onTranscript(e.results[0]?.transcript ?? '', e.isFinal);
      }),
      this.native.addListener('error', (e) => {
        if (started && !closed) listener.onError(toSpeechError(e.error));
      }),
      this.native.addListener('end', () => {
        if (!started || closed) return;
        close();
        listener.onEnd();
      }),
    ];
    const close = () => {
      if (closed) return;
      closed = true;
      subscriptions.forEach((s) => s.remove());
      if (this.current === session) this.current = null;
    };

    const session = {
      stop: () => {
        if (!closed) this.native.stop();
      },
      abort: () => {
        if (closed) return;
        close();
        this.native.abort();
      },
    };
    this.current = session;

    try {
      this.native.start(recognitionOptions(options));
    } catch {
      close();
      listener.onError('unavailable');
      listener.onEnd();
    }
    return session;
  }
}

/**
 * iOS: play-and-record so replies keep playing through the speaker while the
 * microphone is open, ducking other audio. Voice processing (echo
 * cancellation) is on in conversation mode, so the character's own voice
 * isn't heard as the user talking over it.
 */
export function recognitionOptions({ lang, continuous }: SpeechOptions): ExpoSpeechRecognitionOptions {
  return {
    lang,
    interimResults: true,
    continuous,
    addsPunctuation: true,
    iosTaskHint: continuous ? 'confirmation' : 'dictation',
    iosVoiceProcessingEnabled: continuous,
    iosCategory: {
      category: 'playAndRecord',
      categoryOptions: ['defaultToSpeaker', 'allowBluetooth', 'duckOthers'],
      mode: continuous ? 'voiceChat' : 'measurement',
    },
  };
}

export function toSpeechError(code: ExpoSpeechRecognitionErrorCode): SpeechError {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'not-allowed';
    case 'no-speech':
    case 'speech-timeout':
    case 'aborted':
      return 'no-speech';
    case 'audio-capture':
    case 'interrupted':
    case 'busy':
      return 'interrupted';
    default:
      return 'unavailable';
  }
}
