import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { haptics } from '@/shared/ui/haptics';

jest.mock('expo-haptics', () => ({
  ...jest.requireActual('expo-haptics'),
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
}));

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
  jest.clearAllMocks();
});

describe('haptics', () => {
  it('uses Android system haptics on Android, not the vibrator', () => {
    Platform.OS = 'android';
    haptics.send();
    haptics.error();
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(1, Haptics.AndroidHaptics.Confirm);
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenNthCalledWith(2, Haptics.AndroidHaptics.Reject);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('uses Taptic Engine styles on iOS', () => {
    Platform.OS = 'ios';
    haptics.send();
    haptics.select();
    haptics.warning();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Medium);
    expect(Haptics.selectionAsync).toHaveBeenCalled();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Warning);
    expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });

  it('does nothing on the web, and never throws when the device refuses', async () => {
    Platform.OS = 'web';
    haptics.pressIn();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    Platform.OS = 'ios';
    (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(new Error('no taptic engine'));
    expect(() => haptics.stop()).not.toThrow();
    await Promise.resolve();
  });

  it('rate-limits streaming ticks', () => {
    Platform.OS = 'android';
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000);
    haptics.streamTick();
    haptics.streamTick();
    now.mockReturnValue(10_200);
    haptics.streamTick();
    expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });
});
