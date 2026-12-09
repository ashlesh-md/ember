import { ReactNode, useEffect } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { motion } from '../theme/theme';

export type EntranceVariant = 'deal' | 'fromRight' | 'fromLeft' | 'rise';

interface Props {
  children: ReactNode;
  variant?: EntranceVariant;
  delay?: number;
  /** Skip the animation (e.g. history that was already on screen). */
  skip?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * A 3D entrance driven by one shared value (0 to 1) on the UI thread.
 *
 * Deliberately not Reanimated's `entering` layout animations: those take the
 * view out of layout on web while running, and replay when list cells recycle.
 * This stays in normal layout and runs exactly once per mount.
 */
export function Entrance({ children, variant = 'rise', delay = 0, skip = false, style }: Props) {
  const reduceMotion = useReducedMotion();
  const done = skip || reduceMotion;
  const p = useSharedValue(done ? 1 : 0);

  useEffect(() => {
    if (done) return;
    p.value = withDelay(delay, withTiming(1, { duration: 620, easing: Easing.out(Easing.back(1.25)) }));
  }, [delay, done, p]);

  const animated = useAnimatedStyle(() => {
    const k = 1 - p.value; // 1 at start, 0 at rest
    const fade = Math.min(1, p.value * 1.6);
    switch (variant) {
      case 'deal':
        return {
          opacity: fade,
          transform: [
            { perspective: motion.perspective },
            { translateY: k * 70 },
            { rotateX: `${-k * 42}deg` },
            { scale: 1 - k * 0.08 },
          ],
        };
      case 'fromRight':
      case 'fromLeft': {
        const dir = variant === 'fromRight' ? 1 : -1;
        return {
          opacity: fade,
          transform: [
            { perspective: motion.perspective },
            { translateX: dir * k * 36 },
            { translateY: k * 18 },
            { rotateY: `${-dir * k * 28}deg` },
            { scale: 1 - k * 0.12 },
          ],
        };
      }
      default:
        return { opacity: fade, transform: [{ translateY: k * 24 }] };
    }
  });

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}
