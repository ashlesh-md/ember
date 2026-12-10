import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

function fire(effect: () => Promise<void>): void {
  if (!supported) return;
  // Haptics are a nicety: never let a failed vibration surface as an error.
  effect().catch(() => undefined);
}

/** Streaming ticks are rate-limited so a fast reply feels like texture, not a buzz. */
const TICK_INTERVAL_MS = 110;
let lastTick = 0;

/**
 * Semantic haptics. Screens say *what happened*; this module decides how it feels,
 * so the whole app has one consistent tactile language:
 *
 * | moment                 | feel                        |
 * |------------------------|-----------------------------|
 * | finger lands on a card | soft press                  |
 * | toggle / chip          | selection click             |
 * | send                   | medium, confident thump     |
 * | stop                   | rigid, short                |
 * | reply starts / streams | light tap, then fine ticks  |
 * | reply finishes         | soft settle                 |
 * | error / destructive    | system error / warning      |
 */
export const haptics = {
  pressIn: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  select: () => fire(() => Haptics.selectionAsync()),
  send: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  stop: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)),
  replyStarted: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  streamTick: () => {
    const now = Date.now();
    if (now - lastTick < TICK_INTERVAL_MS) return;
    lastTick = now;
    fire(() => Haptics.selectionAsync());
  },
  replyDone: () => fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  error: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  warning: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  success: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
