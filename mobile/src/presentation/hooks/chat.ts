import { useMemo } from 'react';
import { useStore } from 'zustand';

import { Character } from '@/domain/entities/Character';
import { ChatMessage } from '@/domain/entities/Conversation';
import { hasReplyInFlight } from '@/domain/rules/conversationRules';
import { useContainer } from '@/di/ContainerContext';

import { selectConnection, selectConversation, selectHydrated } from '../state/chatStore';

/** Client state: one conversation. Re-renders only when this conversation changes. */
export function useConversation(characterId: string) {
  const { chatStore } = useContainer();
  return useStore(chatStore, selectConversation(characterId));
}

export function useIsReplying(characterId: string): boolean {
  const { chatStore } = useContainer();
  return useStore(chatStore, (s) => hasReplyInFlight(s.conversations[characterId]));
}

export function useConnectionState() {
  const { chatStore } = useContainer();
  return useStore(chatStore, selectConnection);
}

export function useChatHydrated() {
  const { chatStore } = useContainer();
  return useStore(chatStore, selectHydrated);
}

/** Last message preview for list rows; returns a primitive so the row only re-renders when the text changes. */
export function useLastMessagePreview(characterId: string): string | undefined {
  const { chatStore } = useContainer();
  return useStore(chatStore, (s) => {
    const messages = s.conversations[characterId]?.messages;
    const last: ChatMessage | undefined = messages?.[messages.length - 1];
    if (!messages || messages.length < 2 || !last) return undefined;
    return `${last.role === 'user' ? 'You: ' : ''}${last.text}`;
  });
}

/** Intent API for the chat screen: thin bindings over the use cases. */
export function useChatActions(character: Pick<Character, 'id' | 'greeting'> | null | undefined) {
  const { useCases } = useContainer();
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
