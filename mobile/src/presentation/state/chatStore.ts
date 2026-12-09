import { createStore, StoreApi } from 'zustand/vanilla';

import { ConversationMap } from '@/domain/entities/Conversation';
import { ConnectionState } from '@/domain/entities/ReplyEvent';
import { ChatStateStore, ConversationRepository } from '@/domain/ports';

/**
 * Client state for live chats (Zustand).
 *
 * Why Zustand here and TanStack Query for the catalog: conversations are
 * client-owned state that changes ~25x/second while a reply streams. Zustand
 * gives synchronous updates and selector-based subscriptions, so each
 * component re-renders only when its own slice changes. Server-owned data
 * (the catalog) needs caching/refetching instead, which is TanStack Query's job.
 *
 * A vanilla store (not a global hook) is created per container, so tests and
 * previews get isolated instances.
 */
export interface ChatState {
  conversations: ConversationMap;
  connection: ConnectionState;
  hydrated: boolean;
}

export type ChatStore = StoreApi<ChatState>;

export function createChatStore(): ChatStore {
  return createStore<ChatState>()(() => ({ conversations: {}, connection: 'idle', hydrated: false }));
}

/** Adapter: exposes the store through the domain's ChatStateStore port, persisting on change. */
export class ZustandChatStateStore implements ChatStateStore {
  constructor(
    private readonly store: ChatStore,
    private readonly repository: ConversationRepository,
  ) {}

  getConversation(characterId: string) {
    return this.store.getState().conversations[characterId];
  }

  getAll() {
    return this.store.getState().conversations;
  }

  update: ChatStateStore['update'] = (characterId, fn) => {
    const { conversations } = this.store.getState();
    const prev = conversations[characterId];
    const next = fn(prev);
    if (next === prev) return; // unchanged: no render, no disk write
    const updated: Record<string, NonNullable<typeof next>> = { ...conversations };
    if (next) updated[characterId] = next;
    else delete updated[characterId];
    this.store.setState({ conversations: updated });
    this.repository.saveAll(updated);
  };

  restore(conversations: ConversationMap): void {
    this.store.setState((s) => ({ conversations: { ...conversations, ...s.conversations }, hydrated: true }));
  }

  setConnection(connection: ConnectionState): void {
    if (this.store.getState().connection !== connection) this.store.setState({ connection });
  }
}

/* Selectors: subscribe to the smallest slice so unrelated updates don't re-render. */
export const selectConversation = (characterId: string) => (s: ChatState) => s.conversations[characterId];
export const selectConnection = (s: ChatState) => s.connection;
export const selectHydrated = (s: ChatState) => s.hydrated;
