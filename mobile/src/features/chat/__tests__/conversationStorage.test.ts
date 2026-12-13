import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { InMemoryKeyValueStorage } from '@/shared/testing/fakes';

import { ConversationRepositoryImpl } from '../data/ConversationRepositoryImpl';
import { ChatMessage, Conversation } from '../domain/Conversation';

const greeting: ChatMessage = { id: 'g', role: 'assistant', text: 'Hi', createdAt: 0, status: 'done' };
const chat = (id: string, characterId: string, updatedAt = 1, extra: Partial<Conversation> = {}): Conversation => ({
  id,
  characterId,
  updatedAt,
  messages: [greeting],
  ...extra,
});

async function saved(repo: ConversationRepositoryImpl, all: Record<string, Conversation>) {
  repo.saveAll(all);
  await repo.flush();
}

describe('conversation storage (one value per chat)', () => {
  it('round-trips chats, with their character and pin', async () => {
    const storage = new InMemoryKeyValueStorage();
    await saved(new ConversationRepositoryImpl(storage), {
      c_1: chat('c_1', 'nova', 5, { pinned: true }),
      c_2: chat('c_2', 'nova', 7),
    });

    const loaded = await new ConversationRepositoryImpl(storage).loadAll();
    expect(loaded).toEqual({ c_1: chat('c_1', 'nova', 5, { pinned: true }), c_2: chat('c_2', 'nova', 7) });
    expect(await storage.getJson(StorageKeys.conversationIndex)).toEqual(['c_1', 'c_2']);
  });

  it('rewrites only the chats that changed', async () => {
    const storage = new InMemoryKeyValueStorage();
    const repo = new ConversationRepositoryImpl(storage);
    const a = chat('a', 'nova');
    await saved(repo, { a, b: chat('b', 'kabir') });

    const set = jest.spyOn(storage, 'setJson');
    await saved(repo, { a, b: chat('b', 'kabir', 9) });
    // Only chat b; the index is unchanged because no chat came or went.
    expect(set.mock.calls.map(([key]) => key)).toEqual([`${StorageKeys.conversationPrefix}b`]);
  });

  it('deleting a chat removes its value and drops it from the index', async () => {
    const storage = new InMemoryKeyValueStorage();
    const repo = new ConversationRepositoryImpl(storage);
    const a = chat('a', 'nova');
    await saved(repo, { a, b: chat('b', 'nova') });
    await saved(repo, { a });

    expect(storage.data.has(`${StorageKeys.conversationPrefix}b`)).toBe(false);
    expect(await storage.getJson(StorageKeys.conversationIndex)).toEqual(['a']);
  });

  it('moves pre-F7 chats (one per character, in one value) to per-chat values, once', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.legacyConversations, {
      nova: { characterId: 'nova', updatedAt: 3, messages: [greeting] },
      kabir: { updatedAt: 4, messages: [greeting] },
    });

    const migrated = await new ConversationRepositoryImpl(storage).loadAll();
    // The old key (the character id) becomes the chat id.
    expect(migrated).toEqual({ nova: chat('nova', 'nova', 3), kabir: chat('kabir', 'kabir', 4) });
    expect(storage.data.has(StorageKeys.legacyConversations)).toBe(false);
    expect(await new ConversationRepositoryImpl(storage).loadAll()).toEqual(migrated);
  });

  it('a corrupt index or a missing chat loads what it can', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.conversationIndex, ['a', 42, 'gone']);
    await storage.setJson(`${StorageKeys.conversationPrefix}a`, chat('a', 'nova'));
    expect(await new ConversationRepositoryImpl(storage).loadAll()).toEqual({ a: chat('a', 'nova') });

    await storage.setJson(StorageKeys.conversationIndex, { not: 'a list' });
    expect(await new ConversationRepositoryImpl(storage).loadAll()).toEqual({});
  });
});
