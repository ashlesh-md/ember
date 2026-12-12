import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

/** Resting bar heights, as a fraction of `height`: a little speaker silhouette. */
const REST = [0.35, 0.7, 1, 0.55];

/** A small equaliser: still bars at rest, dancing bars while `active` (for example, while speaking). */
export function VoiceWave({ color, active, height = 14 }: { color: string; active: boolean; height?: number }) {
  return (
    <View style={[styles.row, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {REST.map((rest, i) => (
        <Bar key={i} index={i} rest={rest} color={color} active={active} height={height} />
      ))}
    </View>
  );
}

function Bar({ index, rest, color, active, height }: { index: number; rest: number; color: string; active: boolean; height: number }) {
  const reduceMotion = useReducedMotion();
  const level = useSharedValue(rest);

  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(level);
      level.value = withTiming(rest, { duration: 200 });
      return;
    }
    const duration = 260 + index * 70;
    level.value = withDelay(
      index * 90,
      withRepeat(withTiming(index % 2 ? 0.25 : 1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(level);
  }, [active, reduceMotion, index, rest, level]);

  const style = useAnimatedStyle(() => ({ height: Math.max(3, level.value * height) }));
  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  bar: { width: 3, borderRadius: 2 },
});
