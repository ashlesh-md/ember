import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { SpeechInput, SpeechPermission, SpeechSession } from '../../domain/speech';

/** A press shorter than this is a tap, not a hold: show how to use the button instead. */
const TAP_MS = 350;

/**
 * Hold-to-talk dictation (PRD FR-5.1): while the button is held, the device
 * recogniser fills the text field; letting go stops it, and the user can edit
 * before sending. The microphone is asked for on first use only (FR-5.4).
 */
export function useDictation(speech: SpeechInput | undefined, lang: string, onText: (transcript: string) => void) {
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState(false);
  const [available] = useState(() => speech?.isAvailable() ?? false);
  const session = useRef<SpeechSession | null>(null);
  const permission = useRef<SpeechPermission | undefined>(undefined);
  const press = useRef<{ at: number; held: boolean }>({ at: 0, held: false });
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () => () => {
      session.current?.abort();
      clearTimeout(hintTimer.current);
    },
    [],
  );

  const showHint = () => {
    setHint(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(false), 1600);
  };

  const begin = async () => {
    if (!speech) return;
    press.current = { at: Date.now(), held: true };
    if (permission.current !== 'granted') {
      permission.current = await speech.requestPermission();
      if (permission.current !== 'granted') return explainDenied(permission.current);
      // The permission prompt took this press; the next hold will listen.
      if (!press.current.held) return showHint();
    }
    if (!press.current.held) return;
    setListening(true);
    setHint(false);
    session.current = speech.start(
      { lang, continuous: false },
      {
        onTranscript: (text) => onText(text),
        onError: (error) => {
          if (error === 'not-allowed') {
            permission.current = 'denied';
            explainDenied('denied');
          }
        },
        onEnd: () => {
          session.current = null;
          setListening(false);
        },
      },
    );
  };

  const end = () => {
    const quick = Date.now() - press.current.at < TAP_MS;
    press.current.held = false;
    if (!session.current) return;
    if (quick) {
      session.current.abort();
      session.current = null;
      setListening(false);
      showHint();
    } else {
      session.current.stop();
    }
  };

  return { available: available && speech !== undefined, listening, hint, begin, end };
}

/** Denied: typing still works, and Settings is one tap away (FR-5.4). */
export function explainDenied(permission: SpeechPermission) {
  if (permission === 'unavailable') {
    Alert.alert('Voice input unavailable', 'Speech recognition isn’t available on this device right now. You can keep typing.');
    return;
  }
  Alert.alert('Microphone is off', 'To talk instead of typing, allow the microphone and speech recognition for Ember in Settings.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
}
