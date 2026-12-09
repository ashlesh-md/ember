import { AppError } from '@/domain/errors';
import { StorageKeys } from '@/data/local/KeyValueStorage';
import { toCharacter } from '@/data/mappers/characterMapper';
import { toReplyEvent } from '@/data/realtime/WebSocketChatGateway';
import { HttpClient } from '@/data/remote/HttpClient';
import { CharacterRepositoryImpl } from '@/data/repositories/CharacterRepositoryImpl';
import { ConversationRepositoryImpl } from '@/data/repositories/ConversationRepositoryImpl';

import { InMemoryKeyValueStorage } from '../support/fakes';

const dto = {
  id: 'nova', name: 'Nova', tagline: 't', avatar_emoji: '🚀', accent_color: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
};

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

describe('characterMapper', () => {
  it('maps snake_case DTOs to entities and sanitises bad colours', () => {
    expect(toCharacter(dto)).toEqual({
      id: 'nova', name: 'Nova', tagline: 't', avatarEmoji: '🚀', accentColor: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
    });
    expect(toCharacter({ ...dto, accent_color: 'red' }).accentColor).toBe('#7C5CFF');
  });
});

describe('toReplyEvent (wire -> domain)', () => {
  it('maps frames and normalises unknown stop reasons', () => {
    expect(toReplyEvent({ type: 'chat.delta', request_id: 'r', seq: 2, text: 'x' })).toEqual({
      kind: 'delta', requestId: 'r', seq: 2, text: 'x',
    });
    expect(toReplyEvent({ type: 'chat.completed', request_id: 'r', stop_reason: 'weird', output_tokens: 1 })).toEqual({
      kind: 'completed', requestId: 'r', stopReason: 'other',
    });
    expect(toReplyEvent({ type: 'pong' })).toBeNull();
    expect(toReplyEvent({ type: 'chat.error', code: 'bad_frame', message: 'x', retryable: false })).toBeNull();
  });
});

describe('HttpClient', () => {
  it('maps network failures and HTTP errors to AppError', async () => {
    const offline = new HttpClient('http://x', 1000, async () => {
      throw new TypeError('Network request failed');
    });
    await expect(offline.getJson('/a')).rejects.toMatchObject({ code: 'network', retryable: true });

    const notFound = new HttpClient('http://x', 1000, async () => jsonResponse({}, 404));
    await expect(notFound.getJson('/a')).rejects.toMatchObject({ code: 'not_found', retryable: false });
  });
});

describe('CharacterRepositoryImpl', () => {
  it('returns fresh data and caches it', async () => {
    const storage = new InMemoryKeyValueStorage();
    const repo = new CharacterRepositoryImpl(new HttpClient('http://x', 1000, async () => jsonResponse({ characters: [dto] })), storage);
    expect((await repo.getAll())[0]?.avatarEmoji).toBe('🚀');
    expect(storage.data.has(StorageKeys.characters)).toBe(true);
  });

  it('falls back to the cache when offline, and errors when there is none', async () => {
    const storage = new InMemoryKeyValueStorage();
    const failing = new HttpClient('http://x', 1000, async () => {
      throw new Error('down');
    });
    const repo = new CharacterRepositoryImpl(failing, storage);
    await expect(repo.getAll()).rejects.toBeInstanceOf(AppError);

    await storage.setJson(StorageKeys.characters, [toCharacter(dto)]);
    expect(await repo.getAll()).toHaveLength(1);
  });
});

describe('ConversationRepositoryImpl', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('debounces writes and flushes the latest snapshot', async () => {
    const storage = new InMemoryKeyValueStorage();
    const spy = jest.spyOn(storage, 'setJson');
    const repo = new ConversationRepositoryImpl(storage, 500);

    for (let i = 0; i < 25; i++) repo.saveAll({ a: { characterId: 'a', updatedAt: i, messages: [] } });
    expect(spy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(500);
    await Promise.resolve();
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await repo.loadAll()).a?.updatedAt).toBe(24);
  });
});
