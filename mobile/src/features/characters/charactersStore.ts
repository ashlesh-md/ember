import { create } from 'zustand';

import { getJson } from '@/core/api/http';
import { loadJson, saveJson, StorageKeys } from '@/core/storage/storage';

export interface Character {
  id: string;
  name: string;
  tagline: string;
  avatar_emoji: string;
  accent_color: string;
  greeting: string;
  tags: string[];
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

interface CharactersState {
  characters: Character[];
  status: Status;
  error?: string;
  load: () => Promise<void>;
}

/**
 * Stale-while-revalidate: show the cached catalog instantly on launch, then
 * refresh from the network. A failed refresh keeps the cached list visible.
 */
export const useCharactersStore = create<CharactersState>((set, get) => ({
  characters: [],
  status: 'idle',

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading', error: undefined });

    if (get().characters.length === 0) {
      const cached = await loadJson<Character[]>(StorageKeys.characters);
      if (cached?.length) set({ characters: cached });
    }

    try {
      const { characters } = await getJson<{ characters: Character[] }>('/v1/characters');
      set({ characters, status: 'ready' });
      void saveJson(StorageKeys.characters, characters);
    } catch (e) {
      set({ status: get().characters.length ? 'ready' : 'error', error: (e as Error).message });
    }
  },
}));

export const selectCharacter = (id: string) => (s: CharactersState) => s.characters.find((c) => c.id === id);
