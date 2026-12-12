import { useStore } from 'zustand';

import { ageCheckLocked, canChat, EditablePreference, Preferences } from '../domain/Preferences';

import { usePreferencesModule } from './PreferencesModuleContext';

export function usePreferences(): Preferences {
  return useStore(usePreferencesModule().store, (s) => s.preferences);
}

export function usePreferencesHydrated(): boolean {
  return useStore(usePreferencesModule().store, (s) => s.hydrated);
}

/** Where the app should start: onboarding, the under-18 screen, or the app itself. */
export function useEntryGate(): 'loading' | 'onboarding' | 'minor' | 'app' {
  const { store } = usePreferencesModule();
  return useStore(store, (s) => {
    if (!s.hydrated) return 'loading';
    if (canChat(s.preferences)) return 'app';
    return ageCheckLocked(s.preferences, Date.now()) ? 'minor' : 'onboarding';
  });
}

/** Change one setting from anywhere in the UI (e.g. "Turn off reminders" in a chat). */
export function useUpdatePreference(): (key: EditablePreference, value: boolean) => void {
  const { service } = usePreferencesModule();
  return (key, value) => service.update(key, value);
}
