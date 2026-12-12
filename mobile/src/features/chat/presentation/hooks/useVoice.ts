import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { VoicePersona } from '@/features/characters';

import { ChatMessage } from '../../domain/Conversation';
import { nextSpeechChunk } from '../voice/speechChunks';

/**
 * Voice mode, with on-device text-to-speech.
 *
 * - **Live narration:** while voice is on, a reply is read aloud sentence by
 *   sentence *as it streams in*, instead of after it has finished.
 * - **A voice per character:** each character's persona picks a matching
 *   device voice (preferring enhanced ones) and its own pitch and rate.
 * - **Barge-in:** sending a message or stopping a reply silences the character.
 * - **Replay:** any reply can be read aloud on request, even with voice off.
 *
 * Only replies created after `since` are narrated, never history.
 */
export function useVoice(messages: readonly ChatMessage[] | undefined, persona: VoicePersona, since: number) {
  const [enabled, setEnabled] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | undefined>();
  const [voiceId, setVoiceId] = useState<string | undefined>();

  const speakingRef = useRef<string | undefined>(undefined);
  /** Utterances queued and not finished yet. */
  const pending = useRef(0);
  /** Bumped by stop(), so callbacks from cancelled utterances are ignored. */
  const generation = useRef(0);
  /** How far into which reply narration has got. */
  const narrated = useRef<{ id?: string; offset: number; halted?: boolean }>({ offset: 0 });
  /** The newest message seen, to notice when a new one arrives. */
  const lastSeen = useRef<string | undefined>(undefined);

  const setSpeaking = (id: string | undefined) => {
    speakingRef.current = id;
    setSpeakingId(id);
  };

  // Pick the device voice that best fits this character. Browsers load their
  // voice list lazily, so try once more if it comes back empty.
  useEffect(() => {
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) =>
      Speech.getAvailableVoicesAsync()
        .then((voices) => {
          if (!alive) return;
          if (!voices.length && attempt === 0) retry = setTimeout(() => void load(1), 600);
          else setVoiceId(pickVoice(voices, persona));
        })
        .catch(() => undefined);
    void load(0);
    return () => {
      alive = false;
      if (retry) clearTimeout(retry);
    };
  }, [persona]);

  const stop = useCallback(() => {
    generation.current += 1;
    pending.current = 0;
    setSpeaking(undefined);
    void Speech.stop();
  }, []);

  const say = useCallback(
    (text: string, messageId: string) => {
      const gen = generation.current;
      pending.current += 1;
      setSpeaking(messageId);
      const settle = () => {
        if (gen !== generation.current) return;
        pending.current = Math.max(0, pending.current - 1);
        if (pending.current === 0) setSpeaking(undefined);
      };
      Speech.speak(text, {
        language: persona.language,
        voice: voiceId,
        pitch: persona.pitch,
        rate: persona.rate,
        onDone: settle,
        onStopped: settle,
        onError: settle,
      });
    },
    [persona, voiceId],
  );

  const last = messages?.[messages.length - 1];

  // Live narration: speak each finished sentence of the newest reply as it arrives.
  useEffect(() => {
    if (!last || last.createdAt < since) return;

    // Barge-in: a new message (the user's, plus the reply it starts) makes
    // whatever was being read out of date, so the character stops talking.
    if (last.id !== lastSeen.current) {
      lastSeen.current = last.id;
      if (pending.current > 0) stop();
    }
    if (last.role === 'user' || !enabled) return;

    const n = narrated.current;
    if (n.id !== last.id) narrated.current = { id: last.id, offset: 0 };
    const state = narrated.current;

    if (last.status === 'cancelled' || last.status === 'error') {
      if (!state.halted) {
        state.halted = true;
        stop();
      }
      return;
    }
    if (last.status !== 'streaming' && last.status !== 'done') return;

    const final = last.status === 'done';
    for (let c = nextSpeechChunk(last.text, state.offset, final); c; c = nextSpeechChunk(last.text, state.offset, final)) {
      if (c.text) say(c.text, last.id);
      state.offset = c.end;
    }
  }, [enabled, last, since, say, stop]);

  useEffect(() => () => void Speech.stop(), []);

  const toggle = useCallback(() => {
    if (enabled) {
      stop();
    } else if (last?.role === 'assistant' && last.status === 'done') {
      // Turning voice on shouldn't suddenly read out the reply you just read.
      narrated.current = { id: last.id, offset: last.text.length };
    }
    setEnabled(!enabled);
  }, [enabled, last, stop]);

  /** Read one reply aloud, or stop it if it is the one being read. */
  const speakMessage = useCallback(
    (message: ChatMessage) => {
      const wasSpeaking = speakingRef.current === message.id;
      stop();
      if (wasSpeaking) return;
      if (narrated.current.id === message.id) narrated.current.offset = message.text.length;
      let offset = 0;
      for (let c = nextSpeechChunk(message.text, offset, true); c; c = nextSpeechChunk(message.text, offset, true)) {
        if (c.text) say(c.text, message.id);
        offset = c.end;
      }
    },
    [say, stop],
  );

  /** Whether an utterance is queued or playing right now (updated before React re-renders). */
  const isSpeaking = useCallback(() => pending.current > 0, []);

  return { voiceEnabled: enabled, toggleVoice: toggle, speakingId, speakMessage, stopSpeaking: stop, isSpeaking };
}

/** The persona's preferred voices first (enhanced quality wins), then any enhanced voice in the language. */
function pickVoice(voices: Speech.Voice[], persona: VoicePersona): string | undefined {
  const inLanguage = voices
    .filter((v) => v.language.toLowerCase().startsWith(persona.language.toLowerCase()))
    .sort((a, b) => rank(b) - rank(a));
  for (const name of persona.preferredVoices) {
    const match = inLanguage.find((v) => v.name.toLowerCase().startsWith(name.toLowerCase()));
    if (match) return match.identifier;
  }
  return inLanguage.find((v) => v.quality === Speech.VoiceQuality.Enhanced)?.identifier;
}

const rank = (v: Speech.Voice) => (v.quality === Speech.VoiceQuality.Enhanced ? 1 : 0);
