/**
 * App composition root. Builds the shared infrastructure once and hands it to
 * each feature's module factory. It imports only the features' UI-free `module`
 * entry points, so building the app graph never loads a screen.
 */
import { QueryClient } from '@tanstack/react-query';

import type { CharacterRepository } from '@/features/characters';
import { CharactersModule, createCharactersAdapters, createCharactersModule } from '@/features/characters/module';
import { ChatModule, ChatModuleDeps, createChatAdapters, createChatModule } from '@/features/chat/module';
import { API_URL, WS_URL } from '@/shared/config/env';
import { HttpClient } from '@/shared/data/HttpClient';
import { AsyncKeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import { createQueryClient } from './queryClient';

export interface AppContainer {
  queryClient: QueryClient;
  characters: CharactersModule;
  chat: ChatModule;
}

/** Replace any port, e.g. with fakes in tests or a different transport. */
export interface AppOverrides {
  characterRepository?: CharacterRepository;
  chat?: Partial<ChatModuleDeps>;
  queryClient?: QueryClient;
}

const randomIds: IdGenerator = {
  next: (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
};
const systemClock: Clock = { now: () => Date.now() };

export function createAppContainer(overrides: AppOverrides = {}): AppContainer {
  const storage = new AsyncKeyValueStorage();
  const http = new HttpClient(API_URL);

  const characterDeps = overrides.characterRepository
    ? { repository: overrides.characterRepository }
    : createCharactersAdapters({ http, storage });

  return {
    queryClient: overrides.queryClient ?? createQueryClient(),
    characters: createCharactersModule(characterDeps),
    chat: createChatModule({
      ...createChatAdapters({ storage, wsUrl: WS_URL }),
      ids: randomIds,
      clock: systemClock,
      ...overrides.chat,
    }),
  };
}
