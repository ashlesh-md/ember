/** Languages the app is translated into, and that characters reply in (PRD FR-12.1). */
export const LANGUAGES = ['en', 'hi'] as const;
export type AppLanguage = (typeof LANGUAGES)[number];

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** Best match for a device locale such as "hi-IN" or "en_GB"; English otherwise. */
export function toAppLanguage(locale: string | null | undefined): AppLanguage {
  const code = locale?.toLowerCase().split(/[-_]/)[0];
  return isAppLanguage(code) ? code : 'en';
}

/** BCP-47 tag for speech recognition and text to speech. */
export function speechLocale(language: AppLanguage): string {
  return language === 'hi' ? 'hi-IN' : 'en-US';
}
