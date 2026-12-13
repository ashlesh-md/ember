import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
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
import { useT } from '@/shared/i18n';

/** Three dots riding a wave, on the UI thread so they stay smooth while JS parses frames. */
export function TypingDots({ color }: { color: string }) {
  const tr = useT();
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1);
    return () => cancelAnimation(t);
  }, [reduceMotion, t]);

  return (
    <View style={styles.row} accessibilityLabel={tr('chat.typing')}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} t={t} phase={i / 3} color={color} />
      ))}
    </View>
  );
}

function Dot({ t, phase, color }: { t: SharedValue<number>; phase: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const wave = Math.max(0, Math.sin((t.value - phase) * Math.PI * 2));
    return { opacity: 0.35 + wave * 0.65, transform: [{ translateY: -wave * 5 }, { scale: 0.85 + wave * 0.3 }] };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 5, paddingVertical: 7, paddingHorizontal: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
