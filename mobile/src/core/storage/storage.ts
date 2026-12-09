import AsyncStorage from '@react-native-async-storage/async-storage';

/** Versioned keys: bump the version when a stored shape changes incompatibly. */
export const StorageKeys = {
  conversations: 'ember.conversations.v1',
  characters: 'ember.characters.v1',
  settings: 'ember.settings.v1',
} as const;

export async function loadJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // corrupt or unavailable storage must never crash startup
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // best-effort cache
  }
}

/**
 * Debounced writer. Streaming updates state ~25x/second; writing all of it to
 * disk on every frame would waste the JS thread, so writes are coalesced.
 */
export function createDebouncedSaver<T>(key: string, waitMs = 750) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: T | undefined;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (latest !== undefined) void saveJson(key, latest);
  };
  return {
    save(value: T) {
      latest = value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, waitMs);
    },
    flush,
  };
}
