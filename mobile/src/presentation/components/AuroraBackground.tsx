import { memo, useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors, withAlpha } from '../theme/theme';

interface Props {
  /** One to three accent colours for the light pools. */
  tints: readonly string[];
  /** 0..1: how strongly the pools glow. */
  intensity?: number;
}

/**
 * Slowly drifting pools of coloured light behind the content, for depth and mood.
 * Each pool is a tiny dot with a huge soft `boxShadow`: a cheap, cross-platform
 * radial glow that needs no blur view or shader. Only transforms animate.
 */
export const AuroraBackground = memo(function AuroraBackground({ tints, intensity = 1 }: Props) {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(withTiming(1, { duration: 16000, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [reduceMotion, t]);

  const pools = [
    { x: 0.15, y: 0.12, dx: 0.18, dy: 0.06, size: 0.55 },
    { x: 0.9, y: 0.45, dx: -0.2, dy: 0.1, size: 0.5 },
    { x: 0.3, y: 0.9, dx: 0.15, dy: -0.08, size: 0.6 },
  ];

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root]}>
      {pools.map((p, i) => (
        <Pool
          key={i}
          t={t}
          color={tints[i % Math.max(1, tints.length)] ?? colors.primary}
          x={p.x * width}
          y={p.y * height}
          dx={p.dx * width}
          dy={p.dy * height}
          glow={p.size * Math.min(width, 700)}
          alpha={0.28 * intensity}
        />
      ))}
    </View>
  );
});

function Pool({
  t,
  color,
  x,
  y,
  dx,
  dy,
  glow,
  alpha,
}: {
  t: SharedValue<number>;
  color: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  glow: number;
  alpha: number;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x + dx * t.value }, { translateY: y + dy * t.value }, { scale: 1 + t.value * 0.15 }],
  }));
  return (
    <Animated.View
      style={[
        styles.pool,
        { boxShadow: `0px 0px ${glow}px ${glow * 0.45}px ${withAlpha(color, alpha)}` },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, overflow: 'hidden' },
  pool: { position: 'absolute', top: 0, left: 0, width: 2, height: 2, borderRadius: 1 },
});
