/**
 * How a character sounds when replies are read aloud. Device voices differ, so
 * this is a preference list plus pitch and rate, not a fixed voice id.
 */
export interface VoicePersona {
  /** BCP 47 language prefix to pick a voice for. */
  language: string;
  /** Voice names to try first, best match first (iOS, Android and browser names). */
  preferredVoices: readonly string[];
  pitch: number;
  rate: number;
}

const DEFAULT: VoicePersona = { language: 'en', preferredVoices: [], pitch: 1, rate: 1 };

const PERSONAS: Record<string, VoicePersona> = {
  // Warm, bright navigator.
  nova: { language: 'en', preferredVoices: ['Samantha', 'Ava', 'Google US English'], pitch: 1.05, rate: 1 },
  // Slow, low and unhurried.
  sage: { language: 'en', preferredVoices: ['Daniel', 'Arthur', 'Google UK English Male'], pitch: 0.88, rate: 0.88 },
  // Fast and punchy.
  rex: { language: 'en', preferredVoices: ['Alex', 'Evan', 'Tom', 'Google US English'], pitch: 1, rate: 1.12 },
  // Soft bedtime storyteller.
  luna: { language: 'en', preferredVoices: ['Karen', 'Moira', 'Serena', 'Google UK English Female'], pitch: 1.1, rate: 0.85 },
};

export function voicePersonaFor(characterId: string): VoicePersona {
  return PERSONAS[characterId] ?? DEFAULT;
}
