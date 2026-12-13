import { KeyValueStorage } from '../data/KeyValueStorage';
import { Clock, IdGenerator } from '../domain/ports';

/** Test doubles for the shared ports, reused by every feature's tests. */

export class InMemoryKeyValueStorage implements KeyValueStorage {
  readonly data = new Map<string, string>();
  async getJson<T>(key: string): Promise<T | null> {
    const raw = this.data.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }
  async setJson(key: string, value: unknown): Promise<void> {
    this.data.set(key, JSON.stringify(value));
  }
  async remove(key: string): Promise<void> {
    this.data.delete(key);
  }
}

export function sequentialIds(): IdGenerator {
  let n = 0;
  return { next: (prefix) => `${prefix}${++n}` };
}

export const fixedClock = (t = 1_000): Clock => ({ now: () => t });
