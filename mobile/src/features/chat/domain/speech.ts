/**
 * Speech input (PRD F5, TRD TR-24): the port the chat feature uses to turn the
 * user's voice into text. The device's own recogniser sits behind it, so the
 * rest of the feature never imports a speech library.
 */

/** `denied` covers "not yet allowed" and "blocked in Settings": both fall back to typing. */
export type SpeechPermission = 'granted' | 'denied' | 'unavailable';

/**
 * Why listening stopped early.
 * - `not-allowed`: microphone or speech permission was refused.
 * - `no-speech`: nothing was said before the recogniser gave up.
 * - `interrupted`: a call, another app or an audio route change took the microphone.
 * - `unavailable`: no recogniser for this language, or no network where one is needed.
 */
export type SpeechError = 'not-allowed' | 'no-speech' | 'interrupted' | 'unavailable';

export interface SpeechListener {
  /** The whole transcript so far for this session; `final` once the recogniser has settled it. */
  onTranscript(text: string, final: boolean): void;
  onError(error: SpeechError): void;
  /** The session is over (after stop, abort, an error or the recogniser timing out). */
  onEnd(): void;
}

export interface SpeechSession {
  /** Stop listening and deliver the final transcript. */
  stop(): void;
  /** Stop listening and drop everything: no more callbacks for this session. */
  abort(): void;
}

export interface SpeechOptions {
  /** BCP 47 locale, e.g. `en-US` or `hi-IN`. */
  lang: string;
  /** Keep listening across pauses (conversation mode) instead of stopping at the first one. */
  continuous: boolean;
}

export interface SpeechInput {
  isAvailable(): boolean;
  /** Asks only the first time; later calls answer from the saved decision. */
  requestPermission(): Promise<SpeechPermission>;
  /** One session at a time: starting a new one aborts the previous one. */
  start(options: SpeechOptions, listener: SpeechListener): SpeechSession;
}

/** Recogniser locales for the persona language prefixes we ship (FR-5.5: Hindi and English at launch). */
const LOCALES: Record<string, string> = { en: 'en-US', hi: 'hi-IN' };

export function recognitionLocale(language: string): string {
  return language.includes('-') ? language : (LOCALES[language.toLowerCase()] ?? language);
}

/** Transcripts shorter than this are noise (a cough, a click), never a message (FR-5.2 edge cases). */
export const MIN_TRANSCRIPT_CHARS = 2;

export const isMeaningful = (text: string) => text.trim().length >= MIN_TRANSCRIPT_CHARS;
