import { useMemo } from 'react';
import { useStore } from 'zustand';

import { ChatMessage, ChatPartner, Conversation, Rating } from '../../domain/Conversation';
import { RatingReason, ReportReason } from '../../domain/ports';
import { hasUserTurn, listConversations, searchConversations } from '../../domain/conversationList';
import { hasReplyInFlight } from '../../domain/conversationRules';

import { useChatModule } from '../ChatModuleContext';
import { ChatState, selectConnection, selectConversation, selectConversations, selectHydrated } from '../state/chatStore';

/** Client state: one conversation. Re-renders only when this conversation changes. */
export function useConversation(conversationId: string | undefined) {
  const { store } = useChatModule();
  return useStore(store, selectConversation(conversationId));
}

export function useIsReplying(conversationId: string | undefined): boolean {
  const { store } = useChatModule();
  return useStore(store, (s) => !!conversationId && hasReplyInFlight(s.conversations[conversationId]));
}

/** The character's most recent chat with something said in it. */
function latestWithHistory(s: ChatState, characterId: string) {
  let latest: Conversation | undefined;
  for (const c of Object.values(s.conversations)) {
    if (c.characterId === characterId && hasUserTurn(c) && (!latest || c.updatedAt > latest.updatedAt)) latest = c;
  }
  return latest;
}

/** The chat list (PRD FR-7.1), for one character or all, pinned first. */
export function useConversationList(characterId?: string): Conversation[] {
  const { store } = useChatModule();
  const all = useStore(store, selectConversations);
  return useMemo(() => listConversations(all, characterId), [all, characterId]);
}

/** On-device search across every chat (PRD FR-7.2). */
export function useConversationSearch(query: string) {
  const { store } = useChatModule();
  const all = useStore(store, selectConversations);
  return useMemo(() => searchConversations(all, query), [all, query]);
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
    const messages = latestWithHistory(s, characterId)?.messages;
    if (!messages) return undefined;
    // The newest message with text: a reply that failed before any text arrived has none.
    const last: ChatMessage | undefined = messages.findLast((m) => m.text.trim().length > 0);
    if (!last) return undefined;
    return `${last.role === 'user' ? 'You: ' : ''}${last.text}`;
  });
}

/**
 * Characters the user has actually talked to, with when (their latest chat), for "Continue chatting".
 * The selector returns a string so the home screen only re-renders when the list changes.
 */
export function useRecentChats(): { characterId: string; at: number }[] {
  const { store } = useChatModule();
  const key = useStore(store, (s) => {
    const latest = new Map<string, number>();
    for (const c of Object.values(s.conversations)) {
      if (hasUserTurn(c) && c.updatedAt > (latest.get(c.characterId) ?? -1)) latest.set(c.characterId, c.updatedAt);
    }
    return [...latest].map(([characterId, at]) => `${characterId}\u0000${at}`).join('\u0001');
  });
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

/** Chat list actions: new chat, pin, delete (PRD FR-7.1, FR-7.3). */
export function useConversationActions() {
  const { useCases } = useChatModule();
  return useMemo(
    () => ({
      open: (character: ChatPartner, conversationId?: string) => useCases.openConversation.execute(character, conversationId),
      create: (character: ChatPartner) => useCases.newConversation.execute(character),
      pin: (conversationId: string, pinned: boolean) => useCases.pinConversation.execute(conversationId, pinned),
      remove: (conversationId: string) => useCases.deleteConversation.execute(conversationId),
    }),
    [useCases],
  );
}

/** Intent API for one open chat: thin bindings over the use cases. */
export function useChatActions(conversationId: string | undefined) {
  const { useCases } = useChatModule();
  return useMemo(() => {
    const id = conversationId ?? '';
    return {
      send: (text: string) => useCases.sendMessage.execute(id, text),
      cancel: () => useCases.cancelReply.execute(id),
      retry: (messageId: string) => useCases.retryReply.execute(id, messageId),
      regenerate: (messageId: string) => useCases.regenerateReply.execute(id, messageId),
      selectVersion: (messageId: string, index: number) => useCases.regenerateReply.select(id, messageId, index),
      edit: (messageId: string, text: string) => useCases.editLastMessage.execute(id, messageId, text),
      rate: (messageId: string, value: Rating, reasons: RatingReason[]) =>
        useCases.rateReply.execute(id, messageId, value, reasons),
      hideReported: (messageId: string) => useCases.reportMessage.hide(id, messageId),
      undoReport: (messageId: string) => useCases.reportMessage.undo(id, messageId),
      submitReport: (messageId: string, reason: ReportReason, note?: string) =>
        useCases.reportMessage.submit(id, messageId, reason, note),
      acknowledgeSafety: (messageId: string) => useCases.acknowledgeSafety.execute(id, messageId),
    };
  }, [conversationId, useCases]);
}
