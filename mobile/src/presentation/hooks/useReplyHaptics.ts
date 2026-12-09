import { useEffect, useRef } from 'react';

import { ChatMessage } from '@/domain/entities/Conversation';

import { haptics } from '../feedback/haptics';

/**
 * Lets you *feel* the character reply: a tap when it starts typing, fine ticks
 * while tokens stream in, a soft settle when it finishes, a buzz on failure.
 * Only reacts to changes while the screen is open, never to history.
 */
export function useReplyHaptics(messages: readonly ChatMessage[] | undefined): void {
  const last = messages?.[messages.length - 1];
  const reply = last?.role === 'assistant' ? last : undefined;
  const id = reply?.id;
  const status = reply?.status;
  const length = reply?.text.length ?? 0;

  const prev = useRef<{ id?: string; status?: string; length: number } | null>(null);

  useEffect(() => {
    const before = prev.current;
    prev.current = { id, status, length };
    if (!before || !id) return; // first render: baseline only

    const sameReply = before.id === id;
    if (status === 'streaming') {
      if (!sameReply || before.status !== 'streaming') haptics.replyStarted();
      else if (length > before.length) haptics.streamTick();
    } else if (sameReply && status !== before.status) {
      if (status === 'done') haptics.replyDone();
      else if (status === 'error') haptics.error();
    }
  }, [id, status, length]);
}
