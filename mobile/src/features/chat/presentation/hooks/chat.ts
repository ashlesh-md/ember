import { useMemo } from 'react';
import { useStore } from 'zustand';

import { ChatMessage, ChatPartner } from '../../domain/Conversation';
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
    };
  }, [character, useCases]);
}
