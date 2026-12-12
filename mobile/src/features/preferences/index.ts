/**
 * Public API of the preferences feature: onboarding, the age check, settings.
 * Other features read preferences through these hooks or through the module.
 */
export type { Preferences } from './domain/Preferences';
export { useEntryGate, usePreferences, usePreferencesHydrated, useUpdatePreference } from './presentation/hooks';
export { MinorScreen, OnboardingScreen } from './presentation/OnboardingScreen';
export { PreferencesModuleProvider } from './presentation/PreferencesModuleContext';
export { SettingsScreen } from './presentation/SettingsScreen';
