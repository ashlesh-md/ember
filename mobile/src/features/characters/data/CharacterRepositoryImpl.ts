import { Character } from '../domain/Character';
import { AppError } from '@/shared/domain/errors';
import { CharacterRepository } from '../domain/ports';

import { KeyValueStorage, StorageKeys } from '@/shared/data/KeyValueStorage';
import { CharacterDto, toCharacter } from './characterMapper';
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
      const { characters } = await this.http.getJson<{ characters: CharacterDto[] }>('/v1/characters');
      const mapped = characters.map(toCharacter);
      void this.storage.setJson(StorageKeys.characters, mapped);
      return mapped;
    } catch (error) {
      const cached = await this.storage.getJson<Character[]>(StorageKeys.characters);
      if (cached?.length) return cached;
      throw error instanceof AppError ? error : new AppError('unknown', 'Something went wrong.', true);
    }
  }
}
