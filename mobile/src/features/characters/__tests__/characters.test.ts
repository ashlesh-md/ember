import { HttpClient } from '@/shared/data/HttpClient';
import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { AppError } from '@/shared/domain/errors';
import { InMemoryKeyValueStorage } from '@/shared/testing/fakes';

import { CharacterRepositoryImpl } from '../data/CharacterRepositoryImpl';
import { FALLBACK_ACCENT, toCharacter, toCharacters } from '../data/characterMapper';
import { createCharactersModule } from '../module';

const dto = {
  id: 'nova', name: 'Nova', tagline: 't', avatar_emoji: '🚀', accent_color: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
};

const nova = toCharacter(dto)!;

const jsonResponse = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('characterMapper', () => {
  it('maps snake_case DTOs to entities and sanitises bad colours', () => {
    expect(toCharacter(dto)).toEqual({
      id: 'nova', name: 'Nova', tagline: 't', avatarEmoji: '🚀', accentColor: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
    });
    expect(toCharacter({ ...dto, accent_color: 'red' })?.accentColor).toBe(FALLBACK_ACCENT);
  });

  it('drops entries without an id or name, and repairs the rest', () => {
    const raw = dto as unknown as Record<string, unknown>;
    expect(toCharacter({ ...dto, id: '' })).toBeNull();
    expect(toCharacter({ ...raw, name: undefined } as never)).toBeNull();
    expect(toCharacter({ ...raw, tags: ['ok', 3, null, ''], avatar_emoji: 42, greeting: null } as never)).toMatchObject({
      tags: ['ok'],
      avatarEmoji: '💬',
      greeting: 'Hi!',
    });
  });

  it('maps lists defensively: non-arrays, junk items and duplicate ids', () => {
    expect(toCharacters(null)).toEqual([]);
    expect(toCharacters({ characters: [] })).toEqual([]);
    expect(toCharacters([dto, 'junk', null, { ...dto, name: 'Copy' }]).map((c) => c.name)).toEqual(['Nova']);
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

    await storage.setJson(StorageKeys.characters, [nova]);
    expect(await repo.getAll()).toEqual([nova]);
  });

  it('treats an unexpected response body as a failure and uses the cache', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.characters, [nova]);
    for (const body of [{}, { characters: null }, { characters: 'x' }, { characters: [{ bogus: true }] }]) {
      const repo = new CharacterRepositoryImpl(new HttpClient('http://x', 1000, async () => jsonResponse(body)), storage);
      expect(await repo.getAll()).toEqual([nova]);
    }
  });

  it('ignores a corrupt cache instead of crashing', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.characters, [{ nonsense: 1 }, 'x']);
    const repo = new CharacterRepositoryImpl(
      new HttpClient('http://x', 1000, async () => {
        throw new Error('down');
      }),
      storage,
    );
    await expect(repo.getAll()).rejects.toMatchObject({ code: 'network', retryable: true });
  });
});

describe('characters module', () => {
  it('serves the catalog through its use case, from any repository', async () => {
    const module = createCharactersModule({ repository: { getAll: async () => [nova] } });
    expect((await module.getCharacters.execute()).map((c) => c.id)).toEqual(['nova']);
  });
});
