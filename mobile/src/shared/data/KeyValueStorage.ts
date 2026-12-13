import AsyncStorage from '@react-native-async-storage/async-storage';

/** Data-source interface, so repositories can be tested with an in-memory map. */
export interface KeyValueStorage {
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Versioned keys: bump the version when a stored shape changes incompatibly. */
export const StorageKeys = {
  /** Before F7: every chat in one value, keyed by character. Read once to migrate, then removed. */
  legacyConversations: 'ember.conversations.v2',
  /** The ids of every saved chat; each chat is its own value under `conversationPrefix + id`. */
  conversationIndex: 'ember.conversations.v3',
  conversationPrefix: 'ember.conversation.v3.',
  characters: 'ember.characters.v2',
  charactersEtag: 'ember.characters.etag.v1',
  charactersLanguage: 'ember.characters.language.v1',
  preferences: 'ember.preferences.v1',
} as const;

export class AsyncKeyValueStorage implements KeyValueStorage {
  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await AsyncStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null; // corrupt or unavailable storage must never crash startup
    }
  }

  async setJson(key: string, value: unknown): Promise<void> {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch {
      // best-effort cache
    }
  }

  async remove(key: string): Promise<void> {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // best effort, like writes
    }
  }
}
