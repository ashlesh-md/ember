import { Preferences } from './Preferences';

export interface PreferencesRepository {
  load(): Promise<Preferences | null>;
  save(preferences: Preferences): Promise<void>;
}

/** Application state for preferences (implemented by the UI store). */
export interface PreferencesStateStore {
  get(): Preferences;
  set(preferences: Preferences): void;
  setHydrated(): void;
}
