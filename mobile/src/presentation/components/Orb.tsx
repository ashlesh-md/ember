import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { darken, lighten, motion, withAlpha } from '../theme/theme';

interface Props {
  emoji: string;
  color: string;
  size?: number;
  /** The character is typing: the orbit speeds up and the aura pulses. */
  active?: boolean;
  /** Show the orbit ring (off for tiny avatars). */
  orbit?: boolean;
}

const RING_TILT = '72deg';

/**
 * A character's avatar as a lit 3D sphere with a moon on a tilted orbit.
 *
 * The orbit really goes *around* the sphere: the ring is drawn twice, once
 * behind the sphere and once in front but clipped to its lower half, so the
 * moon passes behind the planet and back out in front. No WebGL needed.
 */
export const Orb = memo(function Orb({ emoji, color, size = 48, active = false, orbit = true }: Props) {
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);
  const float = useSharedValue(0);
  const energy = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    spin.value = 0;
    spin.value = withRepeat(withTiming(360, { duration: active ? 2200 : 9000, easing: Easing.linear }), -1);
    return () => cancelAnimation(spin);
  }, [active, reduceMotion, spin]);

  useEffect(() => {
    if (reduceMotion) return;
    float.value = withRepeat(withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(float);
  }, [reduceMotion, float]);

  useEffect(() => {
    if (!active || reduceMotion) {
      energy.value = withSpring(0, motion.springSoft);
      return;
    }
    energy.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(energy);
  }, [active, reduceMotion, energy]);

  const ring = size * 1.5;
  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (float.value - 0.5) * size * 0.08 }],
  }));
  const auraStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + energy.value * 0.4,
    transform: [{ scale: 1 + energy.value * 0.12 }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: motion.perspective }, { rotateX: RING_TILT }, { rotateZ: `${spin.value}deg` }],
  }));

  const renderRing = () => (
    <Animated.View
      style={[
        styles.ring,
        { width: ring, height: ring, borderRadius: ring / 2, borderColor: withAlpha(lighten(color, 0.3), 0.55) },
        ringStyle,
      ]}
    >
      <View
        style={[
          styles.moon,
          {
            width: size * 0.16,
            height: size * 0.16,
            borderRadius: size * 0.08,
            top: -size * 0.08,
            left: ring / 2 - size * 0.08,
            backgroundColor: lighten(color, 0.55),
            boxShadow: `0px 0px ${size * 0.2}px ${withAlpha(color, 0.9)}`,
          },
        ]}
      />
    </Animated.View>
  );

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, floatStyle]}
    >
      <Animated.View
        style={[
          styles.aura,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            boxShadow: `0px 0px ${size * 0.6}px ${size * 0.12}px ${withAlpha(color, 0.6)}`,
          },
          auraStyle,
        ]}
      />

      {orbit ? <View style={[styles.center, { width: ring, height: ring }]}>{renderRing()}</View> : null}

      {/* The sphere: a diagonal light-to-shadow gradient, a specular highlight and an inner rim shadow. */}
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <LinearGradient
          colors={[lighten(color, 0.45), color, darken(color, 0.55)]}
          locations={[0, 0.45, 1]}
          start={{ x: 0.15, y: 0.05 }}
          end={{ x: 0.85, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={{
            position: 'absolute',
            top: size * 0.1,
            left: size * 0.18,
            width: size * 0.38,
            height: size * 0.24,
            borderRadius: size,
            backgroundColor: 'rgba(255,255,255,0.35)',
            transform: [{ rotate: '-25deg' }],
          }}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: size / 2, boxShadow: `inset ${-size * 0.08}px ${-size * 0.1}px ${size * 0.22}px rgba(0,0,0,0.45)` },
          ]}
        />
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={{ fontSize: size * 0.46 }}>{emoji}</Text>
        </View>
      </View>

      {/* Front half of the orbit, clipped to below the equator. */}
      {orbit ? (
        <View pointerEvents="none" style={[styles.frontHalf, { width: ring, height: ring / 2, top: size / 2 }]}>
          <View style={[styles.center, { width: ring, height: ring, top: -ring / 2 }]}>{renderRing()}</View>
        </View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', position: 'absolute' },
  aura: { position: 'absolute' },
  ring: { borderWidth: 1.5 },
  moon: { position: 'absolute' },
  frontHalf: { position: 'absolute', overflow: 'hidden' },
});
