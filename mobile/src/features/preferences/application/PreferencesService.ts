import { Analytics } from '@/shared/domain/analytics';
import { AppLanguage } from '@/shared/domain/language';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import {
  ADULT_AGE,
  ageCheckLocked,
  ageOn,
  BirthDate,
  defaultPreferences,
  EditablePreference,
  isValidBirthDate,
} from '../domain/Preferences';
import { PreferencesRepository, PreferencesStateStore } from '../domain/ports';

export type AgeResult = 'adult' | 'minor' | 'invalid' | 'locked';

/** Use cases for onboarding and settings. */
export class PreferencesService {
  constructor(
    private readonly repository: PreferencesRepository,
    private readonly state: PreferencesStateStore,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly analytics: Analytics,
    /** The device's language, used until the user picks one. */
    private readonly deviceLanguage: AppLanguage = 'en',
  ) {}

  private restoring?: Promise<void>;

  /**
   * Load saved preferences; a missing or unreadable store starts fresh instead of blocking the app.
   * Runs once: React re-runs effects (dev double-invoke, Fast Refresh), and a late second load
   * would overwrite whatever the user chose in between.
   */
  restore(): Promise<void> {
    return (this.restoring ??= this.load());
  }

  private async load(): Promise<void> {
    try {
      const saved = await this.repository.load();
      this.state.set(saved ?? defaultPreferences(this.ids.next('d_'), this.deviceLanguage));
      if (!saved) void this.persist();
    } catch {
      this.state.set(defaultPreferences(this.ids.next('d_'), this.deviceLanguage));
    } finally {
      this.state.setHydrated();
    }
  }

  submitAge(birth: BirthDate): AgeResult {
    const now = this.clock.now();
    const prefs = this.state.get();
    if (ageCheckLocked(prefs, now)) return 'locked';
    if (!isValidBirthDate(birth, new Date(now))) return 'invalid';
    const adult = ageOn(birth, new Date(now)) >= ADULT_AGE;
    this.state.set(adult ? { ...prefs, adult: true, ageRejectedAt: undefined } : { ...prefs, adult: false, ageRejectedAt: now });
    void this.persist();
    return adult ? 'adult' : 'minor';
  }

  completeOnboarding(choices: { analyticsConsent: boolean; romance: boolean }): void {
    const prefs = this.state.get();
    if (prefs.adult !== true) return;
    this.state.set({ ...prefs, ...choices, onboarded: true });
    void this.persist();
    // Tracked after saving consent, so the gate sees the user's real choice.
    this.analytics.track({ name: 'onboarding_completed', romance: choices.romance, analytics: choices.analyticsConsent });
  }

  update(key: EditablePreference, value: boolean): void {
    this.state.set({ ...this.state.get(), [key]: value });
    void this.persist();
  }

  setLanguage(language: AppLanguage): void {
    if (this.state.get().language === language) return;
    this.state.set({ ...this.state.get(), language });
    void this.persist();
  }

  private persist(): Promise<void> {
    return this.repository.save(this.state.get()).catch(() => undefined);
  }
}
