import { createStore, StoreApi } from 'zustand/vanilla';

import { defaultPreferences, Preferences } from '../../domain/Preferences';
import { PreferencesStateStore } from '../../domain/ports';

export interface PreferencesState {
  preferences: Preferences;
  hydrated: boolean;
}

export type PreferencesStore = StoreApi<PreferencesState>;

/** A vanilla store per container, like the chat store, so tests get isolated instances. */
export function createPreferencesStore(): PreferencesStore {
  return createStore<PreferencesState>(() => ({ preferences: defaultPreferences('pending'), hydrated: false }));
}

export class ZustandPreferencesStateStore implements PreferencesStateStore {
  constructor(private readonly store: PreferencesStore) {}
  get(): Preferences {
    return this.store.getState().preferences;
  }
  set(preferences: Preferences): void {
    this.store.setState({ preferences });
  }
  setHydrated(): void {
    this.store.setState({ hydrated: true });
  }
}
