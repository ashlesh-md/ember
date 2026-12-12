import { useMemo } from 'react';
import { useStore } from 'zustand';

import { ChatMessage, ChatPartner, Rating } from '../../domain/Conversation';
import { RatingReason, ReportReason } from '../../domain/ports';
import { hasReplyInFlight } from '../../domain/conversationRules';

import { useChatModule } from '../ChatModuleContext';
import { selectConnection, selectConversation, selectHydrated } from '../state/chatStore';

/** Client state: one conversation. Re-renders only when this conversation changes. */
export function useConversation(characterId: string) {
  const { store } = useChatModule();
  return useStore(store, selectConversation(characterId));
}

export function useIsReplying(characterId: string): boolean {
  const { store } = useChatModule();
  return useStore(store, (s) => hasReplyInFlight(s.conversations[characterId]));
}

export function useConnectionState() {
  const { store } = useChatModule();
  return useStore(store, selectConnection);
}

export function useChatHydrated() {
  const { store } = useChatModule();
  return useStore(store, selectHydrated);
}

/** Last message preview for list rows; returns a primitive so the row only re-renders when the text changes. */
export function useLastMessagePreview(characterId: string): string | undefined {
  const { store } = useChatModule();
  return useStore(store, (s) => {
    const messages = s.conversations[characterId]?.messages;
    if (!messages || messages.length < 2) return undefined;
    // The newest message with text: a reply that failed before any text arrived has none.
    const last: ChatMessage | undefined = messages.findLast((m) => m.text.trim().length > 0);
    if (!last) return undefined;
    return `${last.role === 'user' ? 'You: ' : ''}${last.text}`;
  });
}

/**
 * Characters the user has actually talked to, with when, for "Continue chatting".
 * The selector returns a string so the home screen only re-renders when the list changes.
 */
export function useRecentChats(): { characterId: string; at: number }[] {
  const { store } = useChatModule();
  const key = useStore(store, (s) =>
    Object.values(s.conversations)
      .filter((c) => c.messages.some((m) => m.role === 'user'))
      .map((c) => `${c.characterId}\u0000${c.updatedAt}`)
      .join('\u0001'),
  );
  return useMemo(
    () =>
      key
        ? key.split('\u0001').map((entry) => {
            const [characterId = '', at = '0'] = entry.split('\u0000');
            return { characterId, at: Number(at) };
          })
        : [],
    [key],
  );
}

/** Intent API for the chat screen: thin bindings over the use cases. */
export function useChatActions(character: ChatPartner | null | undefined) {
  const { useCases } = useChatModule();
  return useMemo(() => {
    const id = character?.id ?? '';
    return {
      start: () => character && useCases.startConversation.execute(character),
      send: (text: string) => useCases.sendMessage.execute(id, text),
      cancel: () => useCases.cancelReply.execute(id),
      retry: (messageId: string) => useCases.retryReply.execute(id, messageId),
      clear: () => character && useCases.clearConversation.execute(character),
      regenerate: (messageId: string) => useCases.regenerateReply.execute(id, messageId),
      selectVersion: (messageId: string, index: number) => useCases.regenerateReply.select(id, messageId, index),
      edit: (messageId: string, text: string) => useCases.editLastMessage.execute(id, messageId, text),
      rate: (messageId: string, value: Rating, reasons: RatingReason[]) => useCases.rateReply.execute(id, messageId, value, reasons),
      hideReported: (messageId: string) => useCases.reportMessage.hide(id, messageId),
      undoReport: (messageId: string) => useCases.reportMessage.undo(id, messageId),
      submitReport: (messageId: string, reason: ReportReason, note?: string) =>
        useCases.reportMessage.submit(id, messageId, reason, note),
      acknowledgeSafety: (messageId: string) => useCases.acknowledgeSafety.execute(id, messageId),
    };
  }, [character, useCases]);
}
