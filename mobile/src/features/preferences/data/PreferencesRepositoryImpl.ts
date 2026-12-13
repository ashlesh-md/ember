import { KeyValueStorage, StorageKeys } from '@/shared/data/KeyValueStorage';
import { AppLanguage, isAppLanguage } from '@/shared/domain/language';

import { Preferences } from '../domain/Preferences';
import { PreferencesRepository } from '../domain/ports';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** Read stored preferences like untrusted input; anything unusable means "start onboarding again". */
export function sanitisePreferences(raw: unknown, fallbackLanguage: AppLanguage = 'en'): Preferences | null {
  if (!isObject(raw) || typeof raw.deviceId !== 'string' || raw.deviceId.length < 3) return null;
  const adult = raw.adult === true ? true : raw.adult === false ? false : null;
  return {
    onboarded: adult === true && raw.onboarded === true,
    adult,
    ...(typeof raw.ageRejectedAt === 'number' ? { ageRejectedAt: raw.ageRejectedAt } : {}),
    analyticsConsent: bool(raw.analyticsConsent, true),
    romance: bool(raw.romance, true),
    breakReminders: bool(raw.breakReminders, true),
    // Saved before languages existed: follow the device.
    language: isAppLanguage(raw.language) ? raw.language : fallbackLanguage,
    deviceId: raw.deviceId,
  };
}

export class PreferencesRepositoryImpl implements PreferencesRepository {
  constructor(
    private readonly storage: KeyValueStorage,
    private readonly fallbackLanguage: AppLanguage = 'en',
  ) {}

  async load(): Promise<Preferences | null> {
    return sanitisePreferences(await this.storage.getJson<unknown>(StorageKeys.preferences), this.fallbackLanguage);
  }

  save(preferences: Preferences): Promise<void> {
    return this.storage.setJson(StorageKeys.preferences, preferences);
  }
}

/** ISO country from the device locale ("en-IN" -> "IN"), for local crisis helplines. */
export function deviceCountry(locale: string | undefined = safeLocale()): string | undefined {
  const region = locale?.split(/[-_]/)[1];
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : undefined;
}

function safeLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}
