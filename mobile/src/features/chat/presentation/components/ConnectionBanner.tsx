import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { haptics } from '@/shared/ui/haptics';
import { useConnectionState } from '../hooks/chat';
import { colors, font, motion, spacing, withAlpha } from '@/shared/ui/theme';

/** Drops down when the realtime connection is unhealthy, folds away when it recovers. */
export function ConnectionBanner() {
  const state = useConnectionState();
  const unhealthy = state === 'connecting' || state === 'reconnecting' || state === 'closed';
  const label = state === 'connecting' ? 'Connecting…' : state === 'reconnecting' ? 'Reconnecting…' : 'Offline';
  const shown = useSharedValue(0);

  useEffect(() => {
    // Losing an established connection is worth a nudge; the first connect is not.
    if (state === 'reconnecting' || state === 'closed') haptics.warning();
    shown.value = withSpring(unhealthy ? 1 : 0, motion.springSoft);
  }, [unhealthy, state, shown]);

  const style = useAnimatedStyle(() => ({
    height: shown.value * 30,
    opacity: shown.value,
    transform: [{ perspective: motion.perspective }, { rotateX: `${(1 - shown.value) * -80}deg` }],
  }));

  return (
    <Animated.View style={[styles.banner, style]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      {unhealthy ? <Text style={styles.text}>{label}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    borderRadius: 999,
    backgroundColor: withAlpha(colors.warning, 0.16),
    borderWidth: 1,
    borderColor: withAlpha(colors.warning, 0.4),
  },
  text: { ...font.tiny, color: colors.warning },
});
