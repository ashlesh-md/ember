import { HttpClient } from '@/shared/data/HttpClient';
import { AppError } from '@/shared/domain/errors';

import { CharacterMemory, Memory, MEMORY_CATEGORIES, MemoryCategory } from '../domain/Memory';
import { MemoryGateway } from '../domain/ports';

interface WireMemory {
  id: unknown;
  character_id: unknown;
  category: unknown;
  text: unknown;
  source: unknown;
  updated_at: unknown;
}

/** Server JSON -> domain. Anything malformed is dropped rather than shown. */
export function toMemory(raw: Partial<WireMemory> | null | undefined): Memory | null {
  if (!raw || typeof raw !== 'object') return null;
  const { id, character_id, category, text, source, updated_at } = raw;
  if (typeof id !== 'string' || typeof character_id !== 'string' || typeof text !== 'string' || !text) return null;
  return {
    id,
    characterId: character_id,
    category: MEMORY_CATEGORIES.includes(category as MemoryCategory) ? (category as MemoryCategory) : 'other',
    text,
    source: source === 'user' ? 'user' : 'chat',
    updatedAt: typeof updated_at === 'number' ? updated_at * 1000 : 0,
  };
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * REST adapter. The device id goes in a header, never the URL, until accounts
 * replace it with a signed-in user (PRD F3).
 */
export class MemoryGatewayImpl implements MemoryGateway {
  constructor(
    private readonly http: HttpClient,
    private readonly deviceId: () => string,
  ) {}

  async list(characterId: string): Promise<CharacterMemory> {
    const body = await this.http.getJson<{ enabled?: unknown; memories?: unknown }>(this.characterPath(characterId, 'memories'), this.headers());
    const items = Array.isArray(body?.memories) ? body.memories : [];
    return {
      enabled: body?.enabled !== false,
      memories: items.map((m) => toMemory(m as Partial<WireMemory>)).filter((m): m is Memory => m !== null),
    };
  }

  async add(characterId: string, text: string): Promise<Memory> {
    return this.parse(await this.http.postJson(this.characterPath(characterId, 'memories'), { text }, this.headers()));
  }

  async edit(memoryId: string, text: string): Promise<Memory> {
    return this.parse(await this.http.patchJson(`/v1/memories/${this.id(memoryId)}`, { text }, this.headers()));
  }

  remove(memoryId: string): Promise<void> {
    return this.http.delete(`/v1/memories/${this.id(memoryId)}`, this.headers());
  }

  async setEnabled(characterId: string, enabled: boolean): Promise<void> {
    await this.http.putJson(this.characterPath(characterId, 'memory'), { enabled }, this.headers());
  }

  forgetAll(characterId: string): Promise<void> {
    return this.http.delete(this.characterPath(characterId, 'memories'), this.headers());
  }

  private headers() {
    return { 'X-Device-Id': this.deviceId() };
  }

  private characterPath(characterId: string, leaf: 'memories' | 'memory'): string {
    return `/v1/characters/${this.id(characterId)}/${leaf}`;
  }

  /** Ids go into the path: refuse anything that could change it. */
  private id(value: string): string {
    if (!ID.test(value)) throw new AppError('invalid', 'Invalid id.', false);
    return value;
  }

  private parse(raw: unknown): Memory {
    const memory = toMemory(raw as Partial<WireMemory>);
    if (!memory) throw new AppError('server', 'Unexpected response from server.', false);
    return memory;
  }
}
