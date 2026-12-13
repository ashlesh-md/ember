import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, motion, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { useConnectionState } from '../hooks/chat';

type Notice = {
  tone: 'warning' | 'danger' | 'success';
  title: 'connecting' | 'reconnecting' | 'offline' | 'restored';
  busy: boolean;
};

const NOTICES: Record<'connecting' | 'reconnecting' | 'closed' | 'restored', Notice> = {
  connecting: {
    tone: 'warning',
    title: 'connecting',
    busy: true,
  },
  reconnecting: {
    tone: 'warning',
    title: 'reconnecting',
    busy: true,
  },
  closed: {
    tone: 'danger',
    title: 'offline',
    busy: false,
  },
  restored: {
    tone: 'success',
    title: 'restored',
    busy: false,
  },
};

const TONE = {
  warning: colors.warning,
  danger: colors.danger,
  success: colors.success,
};
/** How long "Back online" stays before folding away. */
const RESTORED_MS = 1800;

/**
 * A floating snackbar for the realtime connection: it slides in over the
 * content (never pushing it down) when the connection is unhealthy, and says
 * "Back online" briefly once it recovers.
 */
export function ConnectionBanner() {
  const state = useConnectionState();
  const unhealthy = state === 'connecting' || state === 'reconnecting' || state === 'closed';
  const reduceMotion = useReducedMotion();

  // Remember the last problem so "Back online" only shows after one, not on first launch.
  const [restored, setRestored] = useState(false);
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (unhealthy) setRestored(false);
    else if (state === 'open' && seen !== 'connecting' && seen !== 'open') setRestored(true);
  }

  useEffect(() => {
    if (state === 'reconnecting' || state === 'closed') haptics.warning();
  }, [state]);

  useEffect(() => {
    if (!restored) return;
    haptics.success();
    const t = setTimeout(() => setRestored(false), RESTORED_MS);
    return () => clearTimeout(t);
  }, [restored]);

  const key = unhealthy ? state : restored ? 'restored' : null;
  const t = useT();
  const [last, setLast] = useState<Notice>(NOTICES.connecting);
  if (key && NOTICES[key] !== last) setLast(NOTICES[key]); // keep the text while it animates out
  const visible = key !== null;

  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = reduceMotion ? withTiming(visible ? 1 : 0, { duration: 150 }) : withSpring(visible ? 1 : 0, motion.springSoft);
  }, [visible, reduceMotion, shown]);

  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: reduceMotion ? [] : [{ translateY: (1 - shown.value) * -24 }, { scale: 0.96 + shown.value * 0.04 }],
  }));

  const tone = TONE[last.tone];
  return (
    <View style={styles.anchor} pointerEvents="none">
      <Animated.View
        style={[styles.toast, { borderColor: withAlpha(tone, 0.35) }, style]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      >
        {Platform.OS === 'ios' ? <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} /> : null}
        <View style={[styles.icon, { backgroundColor: withAlpha(tone, 0.16) }]}>
          {last.busy ? (
            <ActivityIndicator size="small" color={tone} />
          ) : (
            <Text style={[styles.glyph, { color: tone }]}>{last.tone === 'success' ? '✓' : '!'}</Text>
          )}
        </View>
        <View style={styles.text}>
          <Text style={styles.title}>{t(`connection.${last.title}`)}</Text>
          <Text style={styles.detail} numberOfLines={1}>
            {t(`connection.${last.title}Detail`)}
          </Text>
        </View>
        <View
          style={[
            styles.dot,
            {
              backgroundColor: tone,
              boxShadow: `0px 0px 8px ${withAlpha(tone, 0.8)}`,
            },
          ]}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Zero height, so the snackbar floats over whatever comes next instead of pushing it down.
  anchor: { height: 0, zIndex: 20, elevation: 20 },
  toast: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: Platform.OS === 'ios' ? withAlpha(colors.surfaceRaised, 0.7) : colors.surfaceRaised,
    boxShadow: '0px 12px 32px -12px rgba(0,0,0,0.7)',
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 17, fontWeight: '800' },
  text: { flex: 1 },
  title: { ...font.body, color: colors.text, fontWeight: '700' },
  detail: { ...font.caption, color: colors.textMuted },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
