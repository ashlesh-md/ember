import { AppLanguage } from '@/shared/domain/language';

/** The user's choices and the facts onboarding establishes. */
export interface Preferences {
  readonly onboarded: boolean;
  /** Result of the age check; null until answered. The date of birth itself is never stored. */
  readonly adult: boolean | null;
  /** When an under-18 answer was given. Blocks another attempt for a day, so the check can't be guessed. */
  readonly ageRejectedAt?: number;
  readonly analyticsConsent: boolean;
  readonly romance: boolean;
  readonly breakReminders: boolean;
  /** UI language, and the language characters reply in (PRD FR-12.1). */
  readonly language: AppLanguage;
  /** Random per-install id for per-device rate limits. Not linked to the person. */
  readonly deviceId: string;
}

export type EditablePreference = 'analyticsConsent' | 'romance' | 'breakReminders';

export function defaultPreferences(deviceId: string, language: AppLanguage = 'en'): Preferences {
  return {
    onboarded: false,
    adult: null,
    analyticsConsent: true,
    romance: true,
    breakReminders: true,
    language,
    deviceId,
  };
}

export interface BirthDate {
  readonly year: number;
  readonly month: number; // 1-12
  readonly day: number;
}

export const ADULT_AGE = 18;
export const AGE_RETRY_MS = 24 * 60 * 60 * 1000;

/** A real calendar date, not in the future and not absurdly old. */
export function isValidBirthDate({ year, month, day }: BirthDate, now: Date): boolean {
  if (![year, month, day].every(Number.isInteger)) return false;
  if (year < now.getFullYear() - 120 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return false; // 31 Feb
  return date.getTime() <= now.getTime();
}

export function ageOn({ year, month, day }: BirthDate, now: Date): number {
  const hadBirthday = now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
  return now.getFullYear() - year - (hadBirthday ? 0 : 1);
}

/** True while a recent under-18 answer still stands. */
export function ageCheckLocked(prefs: Preferences, now: number): boolean {
  return prefs.adult === false && prefs.ageRejectedAt !== undefined && now - prefs.ageRejectedAt < AGE_RETRY_MS;
}

/** Can the user chat? Only adults who finished onboarding. */
export function canChat(prefs: Preferences): boolean {
  return prefs.onboarded && prefs.adult === true;
}
