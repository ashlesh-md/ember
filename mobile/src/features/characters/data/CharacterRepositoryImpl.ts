import { HttpClient } from '@/shared/data/HttpClient';
import { KeyValueStorage, StorageKeys } from '@/shared/data/KeyValueStorage';
import { AppError } from '@/shared/domain/errors';

import { Character } from '../domain/Character';
import { CharacterRepository } from '../domain/ports';
import { toCharacters } from './characterMapper';

/**
 * Network first with revalidation, cache fallback (TRD TR-32):
 * - the request carries the ETag of the cached catalog, so an unchanged
 *   catalog costs a 304 and no download;
 * - a cold start offline still shows the last known catalog.
 * (In-memory caching, dedupe, retries and background refetch are TanStack
 * Query's job in the presentation layer: no duplication here.)
 */
export class CharacterRepositoryImpl implements CharacterRepository {
  constructor(
    private readonly http: HttpClient,
    private readonly storage: KeyValueStorage,
  ) {}

  async getAll(): Promise<Character[]> {
    const cached = await this.cached();
    try {
      // Only revalidate when there is a copy to keep: a lost cache with a kept ETag must not get a bodiless 304.
      const etag = cached.length ? await this.storage.getJson<string>(StorageKeys.charactersEtag) : null;
      const result = await this.http.getJsonIfChanged<{ characters?: unknown }>('/v1/characters', etag);
      if (!result.changed) return cached;

      const mapped = toCharacters(result.data?.characters);
      if (mapped.length === 0) throw new AppError('server', 'Unexpected response from server.', true);
      void this.storage.setJson(StorageKeys.characters, mapped);
      void this.storage.setJson(StorageKeys.charactersEtag, result.etag);
      return mapped;
    } catch (error) {
      if (cached.length) return cached;
      throw error instanceof AppError ? error : new AppError('unknown', 'Something went wrong.', true);
    }
  }

  /** The cache holds entities we wrote, but storage is still untrusted (older versions, corruption). */
  private async cached(): Promise<Character[]> {
    const raw = await this.storage.getJson<unknown[]>(StorageKeys.characters);
    return toCharacters(Array.isArray(raw) ? raw.map(toDtoShape) : null);
  }
}

/** Cached entities are camelCase; map them back to the DTO shape so one validator covers both. */
function toDtoShape(c: unknown): unknown {
  if (typeof c !== 'object' || c === null) return c;
  const e = c as Record<string, unknown>;
  return { ...e, avatar_emoji: e.avatarEmoji, accent_color: e.accentColor, added_at: e.addedAt };
}
