/** Composition root of the preferences feature. */
import { KeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Analytics } from '@/shared/domain/analytics';
import { AppLanguage } from '@/shared/domain/language';
import { Clock, IdGenerator } from '@/shared/domain/ports';
import { deviceLanguage, setLanguage } from '@/shared/i18n';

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
  /** Defaults to the device's language. */
  language?: AppLanguage;
}

export function createPreferencesModule({
  repository,
  ids,
  clock,
  analytics,
  language = deviceLanguage(),
}: PreferencesModuleDeps): PreferencesModule {
  const store = createPreferencesStore();
  const service = new PreferencesService(repository, new ZustandPreferencesStateStore(store), ids, clock, analytics, language);
  // Translations follow the saved choice the moment it changes, before the next render.
  store.subscribe((s) => setLanguage(s.preferences.language));
  const country = deviceCountry();
  return { store, service, current: () => store.getState().preferences, country: () => country };
}

export function createPreferencesAdapters(infra: { storage: KeyValueStorage }): Pick<PreferencesModuleDeps, 'repository'> {
  return { repository: new PreferencesRepositoryImpl(infra.storage, deviceLanguage()) };
}
