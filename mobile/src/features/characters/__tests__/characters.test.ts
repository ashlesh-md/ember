import { HttpClient } from '@/shared/data/HttpClient';
import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { AppError } from '@/shared/domain/errors';
import { InMemoryKeyValueStorage } from '@/shared/testing/fakes';

import { CharacterRepositoryImpl } from '../data/CharacterRepositoryImpl';
import { FALLBACK_ACCENT, toCharacter, toCharacters } from '../data/characterMapper';
import { createCharactersModule } from '../module';

const dto = {
  id: 'nova', name: 'Nova', tagline: 't', avatar_emoji: '🚀', accent_color: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
  added_at: '2026-12-01',
};

const nova = toCharacter(dto)!;

const jsonResponse = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('characterMapper', () => {
  it('maps snake_case DTOs to entities and sanitises bad colours', () => {
    expect(toCharacter(dto)).toEqual({
      id: 'nova', name: 'Nova', tagline: 't', avatarEmoji: '🚀', accentColor: '#7C5CFF', greeting: 'Hi', tags: ['sci-fi'],
      addedAt: Date.UTC(2026, 11, 1),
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

describe('added_at and tags', () => {
  it('parses ISO dates, keeps cached epoch ms, and treats anything else as unknown', () => {
    expect(toCharacter({ ...dto, added_at: '2026-02-30' })?.addedAt).toBeGreaterThan(0); // JS rolls it over; still a date
    expect(toCharacter({ ...dto, added_at: 'yesterday' })?.addedAt).toBe(0);
    expect(toCharacter({ ...dto, added_at: undefined })?.addedAt).toBe(0);
    expect(toCharacter({ ...dto, added_at: 1234 } as never)?.addedAt).toBe(1234);
    expect(toCharacter({ ...dto, added_at: -5 } as never)?.addedAt).toBe(0);
  });

  it('normalises and de-duplicates tags', () => {
    expect(toCharacter({ ...dto, tags: [' Sci-Fi ', 'sci-fi', 'Cozy'] })?.tags).toEqual(['sci-fi', 'cozy']);
  });
});

const withEtag = (body: unknown, etag: string | null, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
    headers: { get: (name: string) => (name.toLowerCase() === 'etag' ? etag : null) },
  }) as unknown as Response;

describe('CharacterRepositoryImpl revalidation (TR-32)', () => {
  it('stores the ETag, sends it next time, and keeps the cache on 304', async () => {
    const storage = new InMemoryKeyValueStorage();
    const sent: (string | undefined)[] = [];
    let status = 200;
    const http = new HttpClient('http://x', 1000, async (_url, init) => {
      sent.push((init?.headers as Record<string, string>)['If-None-Match']);
      return status === 304 ? withEtag(undefined, '"v1"', 304) : withEtag({ characters: [dto] }, '"v1"');
    });
    const repo = new CharacterRepositoryImpl(http, storage);

    expect((await repo.getAll()).map((c) => c.id)).toEqual(['nova']);
    await Promise.resolve();
    expect(await storage.getJson(StorageKeys.charactersEtag)).toBe('"v1"');

    status = 304;
    expect((await repo.getAll()).map((c) => c.id)).toEqual(['nova']);
    expect(sent).toEqual([undefined, '"v1"']);
  });

  it('does not send an ETag when the cached catalog is gone', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.charactersEtag, '"v1"');
    const sent: (string | undefined)[] = [];
    const http = new HttpClient('http://x', 1000, async (_url, init) => {
      sent.push((init?.headers as Record<string, string>)['If-None-Match']);
      return withEtag({ characters: [dto] }, null);
    });
    await new CharacterRepositoryImpl(http, storage).getAll();
    expect(sent).toEqual([undefined]);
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
