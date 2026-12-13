import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { AnalyticsEvent } from '@/shared/domain/analytics';
import { i18n, setLanguage, t } from '@/shared/i18n';
import { InMemoryKeyValueStorage, sequentialIds } from '@/shared/testing/fakes';

import { deviceCountry, sanitisePreferences } from '../data/PreferencesRepositoryImpl';
import { AGE_RETRY_MS, ageCheckLocked, canChat, defaultPreferences, isValidBirthDate } from '../domain/Preferences';
import { createPreferencesAdapters, createPreferencesModule } from '../module';

const NOW = new Date(2026, 11, 12, 12).getTime(); // 12 Dec 2026

function setup(storage = new InMemoryKeyValueStorage(), now = NOW) {
  const events: AnalyticsEvent[] = [];
  let t = now;
  const module = createPreferencesModule({
    ...createPreferencesAdapters({ storage }),
    ids: sequentialIds(),
    clock: { now: () => t },
    analytics: { track: (e) => events.push(e) },
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { module, storage, events, flush, advance: (ms: number) => (t += ms) };
}

describe('age rules', () => {
  const now = new Date(NOW);
  it('rejects impossible, future and absurd dates', () => {
    expect(isValidBirthDate({ year: 2001, month: 2, day: 31 }, now)).toBe(false);
    expect(isValidBirthDate({ year: 2030, month: 1, day: 1 }, now)).toBe(false);
    expect(isValidBirthDate({ year: 1800, month: 1, day: 1 }, now)).toBe(false);
    expect(isValidBirthDate({ year: 2000, month: 13, day: 1 }, now)).toBe(false);
    expect(isValidBirthDate({ year: 2000.5, month: 1, day: 1 }, now)).toBe(false);
    expect(isValidBirthDate({ year: 2000, month: 2, day: 29 }, now)).toBe(true);
  });

  it('only adults who finished onboarding can chat', () => {
    const base = defaultPreferences('d1');
    expect(canChat(base)).toBe(false);
    expect(canChat({ ...base, adult: true })).toBe(false);
    expect(canChat({ ...base, adult: true, onboarded: true })).toBe(true);
  });
});

describe('onboarding', () => {
  it('starts fresh with a device id, and saves it', async () => {
    const { module, storage, flush } = setup();
    await module.service.restore();
    await flush();
    expect(module.store.getState().hydrated).toBe(true);
    expect(module.current()).toMatchObject({ onboarded: false, adult: null, deviceId: 'd_1' });
    expect(storage.data.has(StorageKeys.preferences)).toBe(true);
  });

  it('turning 18 today counts; one day short does not', async () => {
    const { module } = setup();
    await module.service.restore();
    expect(module.service.submitAge({ year: 2008, month: 12, day: 13 })).toBe('minor');
    const again = setup();
    await again.module.service.restore();
    expect(again.module.service.submitAge({ year: 2008, month: 12, day: 12 })).toBe('adult');
    expect(again.module.service.submitAge({ year: 2008, month: 2, day: 30 })).toBe('invalid');
  });

  it('an under-18 answer locks the check for a day, and the birthday is never stored', async () => {
    const { module, storage, advance, flush } = setup();
    await module.service.restore();
    expect(module.service.submitAge({ year: 2012, month: 5, day: 1 })).toBe('minor');
    expect(module.service.submitAge({ year: 1990, month: 5, day: 1 })).toBe('locked');
    expect(ageCheckLocked(module.current(), NOW)).toBe(true);
    await flush();
    expect(storage.data.get(StorageKeys.preferences)).not.toContain('2012');

    advance(AGE_RETRY_MS);
    expect(module.service.submitAge({ year: 1990, month: 5, day: 1 })).toBe('adult');
  });

  it('completing onboarding saves choices and tracks one event; minors cannot complete it', async () => {
    const { module, events } = setup();
    await module.service.restore();
    module.service.completeOnboarding({ analyticsConsent: true, romance: true });
    expect(module.current().onboarded).toBe(false);

    module.service.submitAge({ year: 1995, month: 1, day: 1 });
    module.service.completeOnboarding({ analyticsConsent: false, romance: false });
    expect(module.current()).toMatchObject({ onboarded: true, analyticsConsent: false, romance: false });
    expect(events).toEqual([{ name: 'onboarding_completed', romance: false, analytics: false }]);

    module.service.update('breakReminders', false);
    expect(module.current().breakReminders).toBe(false);
  });

  it('restores saved preferences, and survives a broken store', async () => {
    const storage = new InMemoryKeyValueStorage();
    const first = setup(storage);
    await first.module.service.restore();
    first.module.service.submitAge({ year: 1995, month: 1, day: 1 });
    first.module.service.completeOnboarding({ analyticsConsent: true, romance: false });
    await first.flush();

    const second = setup(storage);
    await second.module.service.restore();
    expect(second.module.current()).toMatchObject({ onboarded: true, romance: false, deviceId: 'd_1' });

    const broken = createPreferencesModule({
      repository: { load: () => Promise.reject(new Error('disk')), save: () => Promise.reject(new Error('disk')) },
      ids: sequentialIds(),
      clock: { now: () => NOW },
      analytics: { track: () => undefined },
    });
    await broken.service.restore();
    expect(broken.store.getState().hydrated).toBe(true);
    expect(broken.current().onboarded).toBe(false);
    broken.service.update('romance', false); // a failed save must not throw
  });
});

describe('language', () => {
  function withLanguage(language: 'en' | 'hi', storage = new InMemoryKeyValueStorage()) {
    const module = createPreferencesModule({
      ...createPreferencesAdapters({ storage }),
      ids: sequentialIds(),
      clock: { now: () => NOW },
      analytics: { track: () => {} },
      language,
    });
    return { module, storage };
  }
  afterEach(() => setLanguage('en'));

  it('starts in the device language and switches the app when the user picks another', async () => {
    const { module, storage } = withLanguage('hi');
    await module.service.restore();
    expect(module.current().language).toBe('hi');
    expect(i18n.language).toBe('hi');
    expect(t('common.cancel')).toBe('रद्द करें');

    module.service.setLanguage('en');
    expect(i18n.language).toBe('en');
    expect(t('common.cancel')).toBe('Cancel');
    await new Promise((r) => setTimeout(r, 0));
    expect(await storage.getJson(StorageKeys.preferences)).toMatchObject({ language: 'en' });
  });

  it('keeps a saved choice over the device language', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.preferences, { ...defaultPreferences('d_1'), language: 'hi' });
    const { module } = withLanguage('en', storage);
    await module.service.restore();
    expect(module.current().language).toBe('hi');
    expect(i18n.language).toBe('hi');
  });

  it('a second restore (dev double effect, Fast Refresh) never undoes a choice made in between', async () => {
    const storage = new InMemoryKeyValueStorage();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const getJson = storage.getJson.bind(storage);
    let reads = 0;
    // The second read is slow: it resolves only after the user has picked a language.
    jest.spyOn(storage, 'getJson').mockImplementation(async (key) => {
      const value = await getJson(key);
      if (++reads === 2) await gate;
      return value;
    });
    const { module } = withLanguage('en', storage);
    const first = module.service.restore();
    const second = module.service.restore();
    await first;
    module.service.setLanguage('hi');
    release();
    await second;
    await new Promise((r) => setTimeout(r, 0));
    expect(module.current().language).toBe('hi');
    expect(await getJson(StorageKeys.preferences)).toMatchObject({ language: 'hi' });
  });

  it('choosing the current language again does nothing', async () => {
    const { module, storage } = withLanguage('en');
    await module.service.restore();
    const spy = jest.spyOn(storage, 'setJson');
    module.service.setLanguage('en');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('stored preferences are untrusted', () => {
  it('rejects garbage and fixes bad fields', () => {
    expect(sanitisePreferences(null)).toBeNull();
    expect(sanitisePreferences({ deviceId: 'x' })).toBeNull();
    expect(sanitisePreferences([])).toBeNull();
    // "onboarded" without a passed age check is not trusted.
    expect(sanitisePreferences({ deviceId: 'abc', onboarded: true, adult: 'yes', romance: 'no' })).toEqual({
      onboarded: false,
      adult: null,
      analyticsConsent: true,
      romance: true,
      breakReminders: true,
      language: 'en',
      deviceId: 'abc',
    });
    expect(sanitisePreferences({ deviceId: 'abc', adult: false, ageRejectedAt: 5 })).toMatchObject({
      adult: false,
      ageRejectedAt: 5,
    });
  });

  it('keeps a known language and otherwise follows the device', () => {
    expect(sanitisePreferences({ deviceId: 'abc', language: 'hi' })?.language).toBe('hi');
    expect(sanitisePreferences({ deviceId: 'abc', language: 'fr' }, 'hi')?.language).toBe('hi');
    expect(sanitisePreferences({ deviceId: 'abc' })?.language).toBe('en'); // saved before languages existed
  });

  it('reads the country from the locale', () => {
    expect(deviceCountry('en-IN')).toBe('IN');
    expect(deviceCountry('en_us')).toBe('US');
    expect(deviceCountry('en')).toBeUndefined();
    expect(deviceCountry('zh-Hant-TW')).toBeUndefined();
    expect(deviceCountry('')).toBeUndefined();
  });
});
