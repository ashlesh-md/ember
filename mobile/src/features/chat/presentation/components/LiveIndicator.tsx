import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useConnectionState } from '../hooks/chat';
import { useT } from '@/shared/i18n';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

/** "● Live" pill with a sonar ping while the realtime connection is open. */
export function LiveIndicator() {
  const state = useConnectionState();
  const live = state === 'open';
  const t = useT();
  const color = live ? colors.success : colors.warning;
  const reduceMotion = useReducedMotion();
  const ping = useSharedValue(0);

  useEffect(() => {
    if (!live || reduceMotion) return;
    ping.value = 0;
    ping.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(ping);
  }, [live, reduceMotion, ping]);

  const pingStyle = useAnimatedStyle(() => ({
    opacity: live ? 0.7 * (1 - ping.value) : 0,
    transform: [{ scale: 1 + ping.value * 2.2 }],
  }));

  return (
    <View
      style={[styles.pill, { borderColor: withAlpha(color, 0.4), backgroundColor: withAlpha(color, 0.12) }]}
      accessibilityLabel={live ? t('connection.liveA11y') : t('connection.liveA11yConnecting')}
    >
      <View style={styles.dotWrap}>
        <Animated.View style={[styles.dot, { backgroundColor: color }, pingStyle]} />
        <View style={[styles.dot, { backgroundColor: color }]} />
      </View>
      <Text style={[styles.label, { color }]}>{live ? t('connection.live') : t('connection.liveBadgeConnecting')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dotWrap: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  label: { ...font.tiny },
});
