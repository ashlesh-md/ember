import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import { AppErrorCode } from '@/shared/domain/errors';
import { AppLanguage, toAppLanguage } from '@/shared/domain/language';

import { en } from './locales/en';
import { hi } from './locales/hi';

/** The language the device asks for, if we support it. */
export function deviceLanguage(): AppLanguage {
  return toAppLanguage(getLocales()[0]?.languageTag);
}

// Our own instance (not the library's global) so nothing else can reconfigure it. Fast Refresh re-runs
// this module while the app keeps running: reuse the instance so the chosen language survives, and
// reload its strings so translation edits show up.
const holder = globalThis as { __emberI18n?: ReturnType<typeof createInstance> };
const i18next = holder.__emberI18n ?? createInstance();

if (holder.__emberI18n) {
  i18next.addResourceBundle('en', 'translation', en, true, true);
  i18next.addResourceBundle('hi', 'translation', hi, true, true);
} else {
  holder.__emberI18n = i18next;
  void i18next.use(initReactI18next).init({
    resources: { en: { translation: en }, hi: { translation: hi } },
    lng: deviceLanguage(),
    fallbackLng: 'en',
    initAsync: false, // resources are bundled: no flash of untranslated keys
    interpolation: { escapeValue: false }, // React Native renders text, not HTML
    returnNull: false,
  });
}

export const i18n = i18next;

/** Translate outside React (alerts, view-model helpers). Components use `useT`. */
export const t = i18next.t.bind(i18next);

/** The translate function; its identity changes with the language, so it can key memos. */
export type Translate = ReturnType<typeof useTranslation>['t'];

export function useT(): Translate {
  return useTranslation().t;
}

/** The language the UI is showing; components re-render when it changes. */
export function useLanguage(): AppLanguage {
  return toAppLanguage(useTranslation().i18n.language);
}

export function setLanguage(language: AppLanguage): void {
  if (i18next.language !== language) void i18next.changeLanguage(language);
}

const ERROR_CODES: readonly AppErrorCode[] = ['network', 'server', 'not_found', 'invalid', 'unknown'];

/** User-facing text for an app error; the error's own message is for logs. */
export function errorText(error: unknown): string {
  const raw = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const code: AppErrorCode =
    typeof raw === 'string' && ERROR_CODES.includes(raw as AppErrorCode) ? (raw as AppErrorCode) : 'unknown';
  return t(`errors.${code}`);
}

/** Text for a failed reply, from the server's or the app's error code. */
export function replyErrorText(code: string | undefined): string {
  return code && code in en.errors.reply ? t(`errors.reply.${code as keyof typeof en.errors.reply}`) : t('errors.reply.failed');
}
