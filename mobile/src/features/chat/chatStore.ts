import { create } from 'zustand';

import { ConnectionState } from '@/core/realtime/RealtimeClient';
import { createDebouncedSaver, loadJson, StorageKeys } from '@/core/storage/storage';

import { Conversation, isInFlight } from './model';

interface ChatState {
  conversations: Record<string, Conversation>;
  connection: ConnectionState;
  hydrated: boolean;
  /** Apply a pure transition to one conversation. */
  update: (characterId: string, fn: (c: Conversation | undefined) => Conversation | undefined) => void;
  setConnection: (s: ConnectionState) => void;
  clear: (characterId: string) => void;
}

const saver = createDebouncedSaver<Record<string, Conversation>>(StorageKeys.conversations);

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: {},
  connection: 'idle',
  hydrated: false,

  update: (characterId, fn) => {
    const prev = get().conversations[characterId];
    const next = fn(prev);
    if (next === prev) return;
    const conversations = { ...get().conversations };
    if (next) conversations[characterId] = next;
    else delete conversations[characterId];
    set({ conversations });
    saver.save(conversations);
  },

  setConnection: (connection) => set({ connection }),

  clear: (characterId) => get().update(characterId, () => undefined),
}));

/** Restore conversations from disk. Replies that were mid-stream when the app died become retryable errors. */
export async function hydrateChatStore(): Promise<void> {
  const stored = await loadJson<Record<string, Conversation>>(StorageKeys.conversations);
  const conversations: Record<string, Conversation> = {};
  for (const [id, convo] of Object.entries(stored ?? {})) {
    conversations[id] = {
      ...convo,
      messages: convo.messages.map((m) =>
        isInFlight(m) ? { ...m, status: 'error', error: { message: 'Reply was interrupted.', retryable: true } } : m,
      ),
    };
  }
  // Merge so anything created before hydration finished is not lost.
  useChatStore.setState((s) => ({ conversations: { ...conversations, ...s.conversations }, hydrated: true }));
}

/** Selectors: subscribe to the smallest slice so unrelated updates don't re-render. */
export const selectConversation = (characterId: string) => (s: ChatState) => s.conversations[characterId];
export const selectConnection = (s: ChatState) => s.connection;
