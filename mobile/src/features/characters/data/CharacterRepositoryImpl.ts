import { Character } from '../domain/Character';
import { AppError } from '@/shared/domain/errors';
import { CharacterRepository } from '../domain/ports';

import { KeyValueStorage, StorageKeys } from '@/shared/data/KeyValueStorage';
import { toCharacters } from './characterMapper';
import { HttpClient } from '@/shared/data/HttpClient';

/**
 * Network first, cache fallback: a cold start offline still shows the last
 * known catalog. (In-memory caching, dedupe, retries and background refetch
 * are TanStack Query's job in the presentation layer: no duplication here.)
 */
export class CharacterRepositoryImpl implements CharacterRepository {
  constructor(
    private readonly http: HttpClient,
    private readonly storage: KeyValueStorage,
  ) {}

  async getAll(): Promise<Character[]> {
    try {
      const body = await this.http.getJson<{ characters?: unknown }>('/v1/characters');
      const mapped = toCharacters(body?.characters);
      if (mapped.length === 0) throw new AppError('server', 'Unexpected response from server.', true);
      void this.storage.setJson(StorageKeys.characters, mapped);
      return mapped;
    } catch (error) {
      // The cache holds entities we wrote, but storage is still untrusted (older versions, corruption).
      const cached = toCharacters(
        (await this.storage.getJson<unknown[]>(StorageKeys.characters))?.map((c) => toDtoShape(c)),
      );
      if (cached.length) return cached;
      throw error instanceof AppError ? error : new AppError('unknown', 'Something went wrong.', true);
    }
  }
}

/** Cached entities are camelCase; map them back to the DTO shape so one validator covers both. */
function toDtoShape(c: unknown): unknown {
  if (typeof c !== 'object' || c === null) return c;
  const e = c as Record<string, unknown>;
  return { ...e, avatar_emoji: e.avatarEmoji, accent_color: e.accentColor };
}
