import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

type Moment =
  'pressIn' | 'select' | 'send' | 'stop' | 'replyStarted' | 'streamTick' | 'replyDone' | 'error' | 'warning' | 'success';

/**
 * How each moment feels on each platform (PRD FR-12.2). iOS uses the Taptic
 * Engine styles; Android uses its system haptic constants, which respect the
 * user's touch-feedback setting and need no vibrate permission, unlike the
 * Vibrator fallback expo-haptics would otherwise use.
 *
 * | moment                 | iOS                    | Android               |
 * |------------------------|------------------------|-----------------------|
 * | finger lands on a card | soft impact            | virtual key           |
 * | toggle / chip          | selection              | segment tick          |
 * | send                   | medium impact          | confirm               |
 * | stop                   | rigid impact           | gesture end           |
 * | reply starts           | light impact           | clock tick            |
 * | reply streams          | selection, rate-limited| frequent segment tick |
 * | reply finishes         | soft impact            | context click         |
 * | error                  | error notification     | reject                |
 * | warning / destructive  | warning notification   | long press            |
 * | success                | success notification   | confirm               |
 */
const IOS: Record<Moment, () => Promise<void>> = {
  pressIn: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft),
  select: () => Haptics.selectionAsync(),
  send: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  stop: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid),
  replyStarted: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  streamTick: () => Haptics.selectionAsync(),
  replyDone: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
};

const ANDROID: Record<Moment, Haptics.AndroidHaptics> = {
  pressIn: Haptics.AndroidHaptics.Virtual_Key,
  select: Haptics.AndroidHaptics.Segment_Tick,
  send: Haptics.AndroidHaptics.Confirm,
  stop: Haptics.AndroidHaptics.Gesture_End,
  replyStarted: Haptics.AndroidHaptics.Clock_Tick,
  streamTick: Haptics.AndroidHaptics.Segment_Frequent_Tick,
  replyDone: Haptics.AndroidHaptics.Context_Click,
  error: Haptics.AndroidHaptics.Reject,
  warning: Haptics.AndroidHaptics.Long_Press,
  success: Haptics.AndroidHaptics.Confirm,
};

function fire(moment: Moment): void {
  const effect =
    Platform.OS === 'ios'
      ? IOS[moment]
      : Platform.OS === 'android'
        ? () => Haptics.performAndroidHapticsAsync(ANDROID[moment])
        : null;
  // Haptics are a nicety: never let a failed vibration surface as an error.
  effect?.().catch(() => undefined);
}

/** Streaming ticks are rate-limited so a fast reply feels like texture, not a buzz. */
const TICK_INTERVAL_MS = 110;
let lastTick = 0;

/** Semantic haptics: screens say *what happened*; the table above decides how it feels. */
export const haptics = {
  pressIn: () => fire('pressIn'),
  select: () => fire('select'),
  send: () => fire('send'),
  stop: () => fire('stop'),
  replyStarted: () => fire('replyStarted'),
  streamTick: () => {
    const now = Date.now();
    if (now - lastTick < TICK_INTERVAL_MS) return;
    lastTick = now;
    fire('streamTick');
  },
  replyDone: () => fire('replyDone'),
  error: () => fire('error'),
  warning: () => fire('warning'),
  success: () => fire('success'),
};
