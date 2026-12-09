import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';

import { ChatMessage } from '@/domain/entities/Conversation';

/**
 * Voice mode: read each finished reply aloud with on-device text-to-speech.
 * Only replies that complete while the screen is open are spoken, never history.
 */
export function useVoiceReplies(messages: readonly ChatMessage[] | undefined) {
  const [enabled, setEnabled] = useState(false);
  const spoken = useRef<string | undefined>(undefined);

  const last = messages?.[messages.length - 1];
  const lastDoneReplyId = last?.role === 'assistant' && last.status === 'done' ? last.id : undefined;

  useEffect(() => {
    if (spoken.current === undefined) {
      spoken.current = lastDoneReplyId ?? ''; // baseline on mount: don't read old messages
      return;
    }
    if (!lastDoneReplyId || lastDoneReplyId === spoken.current) return;
    spoken.current = lastDoneReplyId;
    if (enabled && last) Speech.speak(last.text, { rate: 1.0 });
  }, [lastDoneReplyId, enabled, last]);

  useEffect(() => {
    if (!enabled) void Speech.stop();
  }, [enabled]);

  useEffect(() => () => void Speech.stop(), []);

  return { voiceEnabled: enabled, toggleVoice: () => setEnabled((v) => !v) };
}
