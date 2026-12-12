import AsyncStorage from '@react-native-async-storage/async-storage';

import { AsyncKeyValueStorage } from '../data/KeyValueStorage';

describe('AsyncKeyValueStorage', () => {
  const storage = new AsyncKeyValueStorage();
  beforeEach(() => AsyncStorage.clear());

  it('round-trips JSON values', async () => {
    await storage.setJson('k', { a: [1, 2] });
    expect(await storage.getJson('k')).toEqual({ a: [1, 2] });
    expect(await storage.getJson('missing')).toBeNull();
  });

  it('reads corrupt data as missing instead of throwing', async () => {
    await AsyncStorage.setItem('k', '{not json');
    expect(await storage.getJson('k')).toBeNull();
  });

  it('never throws when the device storage fails', async () => {
    const get = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('io'));
    const set = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    await expect(storage.getJson('k')).resolves.toBeNull();
    await expect(storage.setJson('k', 1)).resolves.toBeUndefined();
    get.mockRestore();
    set.mockRestore();
  });
});
