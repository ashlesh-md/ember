/**
 * App composition root. Builds the shared infrastructure once and hands it to
 * each feature's module factory. It imports only the features' UI-free `module`
 * entry points, so building the app graph never loads a screen.
 */
import { QueryClient } from '@tanstack/react-query';

import type { CharacterRepository } from '@/features/characters';
import { CharactersModule, createCharactersAdapters, createCharactersModule } from '@/features/characters/module';
import { ChatModule, ChatModuleDeps, createChatAdapters, createChatModule } from '@/features/chat/module';
import { createMemoryAdapters, createMemoryModule, MemoryModule, MemoryModuleDeps } from '@/features/memory/module';
import {
  createPreferencesAdapters,
  createPreferencesModule,
  PreferencesModule,
  PreferencesModuleDeps,
} from '@/features/preferences/module';
import { API_URL, WS_URL } from '@/shared/config/env';
import { ConsentGatedAnalytics, ConsoleAnalytics, noopAnalytics } from '@/shared/data/analytics';
import { HttpClient } from '@/shared/data/HttpClient';
import { AsyncKeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import { createQueryClient } from './queryClient';

export interface AppContainer {
  queryClient: QueryClient;
  characters: CharactersModule;
  chat: ChatModule;
  memory: MemoryModule;
  preferences: PreferencesModule;
}

/** Replace any port, e.g. with fakes in tests or a different transport. */
export interface AppOverrides {
  characterRepository?: CharacterRepository;
  chat?: Partial<ChatModuleDeps>;
  preferences?: Partial<PreferencesModuleDeps>;
  memory?: Partial<MemoryModuleDeps>;
  /** Where analytics events go once the user agrees. PostHog plugs in here (TRD D6). */
  analytics?: Analytics;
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

  // Consent is read on every event, so turning analytics off in Settings takes effect at once.
  let consent = (): boolean => false;
  const analytics = new ConsentGatedAnalytics(overrides.analytics ?? (__DEV__ ? new ConsoleAnalytics() : noopAnalytics), () =>
    consent(),
  );

  const preferences = createPreferencesModule({
    ...createPreferencesAdapters({ storage }),
    ids: randomIds,
    clock: systemClock,
    analytics,
    ...overrides.preferences,
  });
  consent = () => preferences.current().analyticsConsent;

  return {
    queryClient: overrides.queryClient ?? createQueryClient(),
    characters: createCharactersModule(characterDeps),
    preferences,
    memory: createMemoryModule({
      ...createMemoryAdapters({ http, deviceId: () => preferences.current().deviceId }),
      ...overrides.memory,
    }),
    chat: createChatModule({
      ...createChatAdapters({ storage, http, wsUrl: WS_URL }),
      options: {
        current: () => {
          const p = preferences.current();
          return { romance: p.romance, language: p.language, deviceId: p.deviceId, country: preferences.country() };
        },
      },
      analytics,
      ids: randomIds,
      clock: systemClock,
      ...overrides.chat,
    }),
  };
}
