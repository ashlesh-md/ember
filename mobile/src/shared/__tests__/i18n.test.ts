import { isAppLanguage, speechLocale, toAppLanguage } from '@/shared/domain/language';
import { errorText, i18n, replyErrorText, setLanguage, t } from '@/shared/i18n';
import { en } from '@/shared/i18n/locales/en';
import { hi } from '@/shared/i18n/locales/hi';

/** Every key path in a dictionary, e.g. "chat.reasons.too_long". */
function keys(dictionary: object, prefix = ''): string[] {
  return Object.entries(dictionary).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : keys(value as object, `${prefix}${key}.`),
  );
}

/** The {{placeholders}} a string expects. */
const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();

function valueAt(dictionary: object, path: string): string {
  return path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], dictionary) as string;
}

afterEach(() => setLanguage('en'));

describe('translations', () => {
  it('Hindi has every English string, with the same placeholders, and nothing left empty', () => {
    expect(keys(hi).sort()).toEqual(keys(en).sort());
    for (const key of keys(en)) {
      expect(valueAt(hi, key).trim()).not.toBe('');
      expect({ key, placeholders: placeholders(valueAt(hi, key)) }).toEqual({
        key,
        placeholders: placeholders(valueAt(en, key)),
      });
    }
  });

  it('switches language at runtime, with plurals and interpolation', () => {
    expect(t('memory.forgetBody', { name: 'Mira', count: 1 })).toBe(
      'Mira will forget the 1 thing on this list. This can’t be undone.',
    );
    expect(t('home.results', { count: 3 })).toBe('3 characters');
    setLanguage('hi');
    expect(i18n.language).toBe('hi');
    expect(t('home.results', { count: 3 })).toBe('3 कैरेक्टर');
    expect(t('chat.whatRemembers', { name: 'Mira' })).toBe('Mira को क्या याद है');
  });

  it('shows app errors by code, never the technical message', () => {
    expect(errorText({ code: 'network', message: "Can't reach the server. Is the backend running?" })).toBe(
      'Can’t reach Ember. Check your connection.',
    );
    expect(errorText({ code: 'weird' })).toBe('Something went wrong.');
    expect(errorText(new Error('boom'))).toBe('Something went wrong.');
    expect(errorText(undefined)).toBe('Something went wrong.');
  });

  it('explains failed replies by code, with a generic fallback', () => {
    expect(replyErrorText('rate_limited')).toBe('You’re sending messages too fast.');
    expect(replyErrorText('overloaded')).toBe('Couldn’t get a reply.');
    expect(replyErrorText(undefined)).toBe('Couldn’t get a reply.');
    setLanguage('hi');
    expect(replyErrorText('connection_lost')).toBe('कनेक्शन टूट गया।');
  });
});

describe('app language', () => {
  it('maps device locales to a supported language', () => {
    expect(toAppLanguage('hi-IN')).toBe('hi');
    expect(toAppLanguage('en_GB')).toBe('en');
    expect(toAppLanguage('fr-FR')).toBe('en');
    expect(toAppLanguage(null)).toBe('en');
    expect(isAppLanguage('hi')).toBe(true);
    expect(isAppLanguage(3)).toBe(false);
  });

  it('gives speech a full locale', () => {
    expect(speechLocale('hi')).toBe('hi-IN');
    expect(speechLocale('en')).toBe('en-US');
  });
});
