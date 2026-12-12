import { HttpClient } from '@/shared/data/HttpClient';
import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { AppError } from '@/shared/domain/errors';
import { InMemoryKeyValueStorage } from '@/shared/testing/fakes';

import { CharacterRepositoryImpl } from '../data/CharacterRepositoryImpl';
import { toCharacter } from '../data/characterMapper';
import { createCharactersModule } from '../module';

const dto = {
  id: 'nova', name: 'Nova', tagline: 't', avatar_emoji: '🚀', accent_color: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
};

const jsonResponse = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('characterMapper', () => {
  it('maps snake_case DTOs to entities and sanitises bad colours', () => {
    expect(toCharacter(dto)).toEqual({
      id: 'nova', name: 'Nova', tagline: 't', avatarEmoji: '🚀', accentColor: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
    });
    expect(toCharacter({ ...dto, accent_color: 'red' }).accentColor).toBe('#7C5CFF');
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

describe('characters module', () => {
  it('serves the catalog through its use case, from any repository', async () => {
    const module = createCharactersModule({ repository: { getAll: async () => [toCharacter(dto)] } });
    expect((await module.getCharacters.execute()).map((c) => c.id)).toEqual(['nova']);
  });
});
