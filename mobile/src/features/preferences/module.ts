/** Composition root of the preferences feature. */
import { KeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import { PreferencesService } from './application/PreferencesService';
import { deviceCountry, PreferencesRepositoryImpl } from './data/PreferencesRepositoryImpl';
import { Preferences } from './domain/Preferences';
import { PreferencesRepository } from './domain/ports';
import { createPreferencesStore, PreferencesStore, ZustandPreferencesStateStore } from './presentation/state/preferencesStore';

export interface PreferencesModule {
  store: PreferencesStore;
  service: PreferencesService;
  current(): Preferences;
  country(): string | undefined;
}

export interface PreferencesModuleDeps {
  repository: PreferencesRepository;
  ids: IdGenerator;
  clock: Clock;
  analytics: Analytics;
}

export function createPreferencesModule({ repository, ids, clock, analytics }: PreferencesModuleDeps): PreferencesModule {
  const store = createPreferencesStore();
  const service = new PreferencesService(repository, new ZustandPreferencesStateStore(store), ids, clock, analytics);
  const country = deviceCountry();
  return { store, service, current: () => store.getState().preferences, country: () => country };
}

export function createPreferencesAdapters(infra: { storage: KeyValueStorage }): Pick<PreferencesModuleDeps, 'repository'> {
  return { repository: new PreferencesRepositoryImpl(infra.storage) };
}
