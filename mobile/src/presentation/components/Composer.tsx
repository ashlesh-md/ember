import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptics } from '../feedback/haptics';
import { colors, darken, depth, font, lighten, motion, radius, spacing, withAlpha } from '../theme/theme';

interface Props {
  accent: string;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

const MAX_LEN = 2000;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Frosted-glass composer. The send button is a little 3D object: it rises and
 * spins into view as you type, sinks when pressed, and turns into a pulsing
 * stop button while the character replies.
 */
export function Composer({ accent, busy, onSend, onStop }: Props) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const canSend = !busy && text.trim().length > 0;
  const reduceMotion = useReducedMotion();

  const ready = useSharedValue(0);
  const pressed = useSharedValue(0);
  const focus = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    ready.value = withSpring(canSend || busy ? 1 : 0, motion.spring);
  }, [canSend, busy, ready]);

  useEffect(() => {
    focus.value = withTiming(focused ? 1 : 0, { duration: 220 });
  }, [focused, focus]);

  useEffect(() => {
    if (!busy || reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(pulse);
  }, [busy, reduceMotion, pulse]);

  const send = () => {
    if (!canSend) return;
    haptics.send();
    onSend(text);
    setText('');
  };

  const stop = () => {
    haptics.stop();
    onStop();
  };

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ready.value, [0, 1], [0.55, 1]),
    transform: [
      { perspective: motion.perspective },
      { rotateY: `${interpolate(ready.value, [0, 1], [-35, 0])}deg` },
      { scale: interpolate(ready.value, [0, 1], [0.9, 1]) - pressed.value * 0.1 },
    ],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: (1 - pulse.value) * 0.6,
    transform: [{ scale: 1 + pulse.value * 0.7 }],
  }));

  const inputStyle = useAnimatedStyle(() => ({
    borderColor: focus.value > 0.5 ? withAlpha(accent, 0.7) : colors.border,
    boxShadow: focus.value > 0.5 ? depth.glow(accent, 18, 0.35) : 'none',
  }));

  const pressHandlers = {
    onPressIn: () => {
      pressed.value = withSpring(1, motion.spring);
    },
    onPressOut: () => {
      pressed.value = withSpring(0, motion.springSoft);
    },
  };

  return (
    <View style={styles.wrap}>
      <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={styles.bar}>
        <Animated.View style={[styles.inputShell, inputStyle]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Message…"
            placeholderTextColor={colors.textFaint}
            style={[styles.input, webNoOutline]}
            multiline
            maxLength={MAX_LEN}
            onKeyPress={
              Platform.OS === 'web'
                ? (e) => {
                    // Desktop browsers: Enter sends, Shift+Enter adds a newline.
                    const ev = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                    if (ev.key === 'Enter' && !ev.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }
                : undefined
            }
            accessibilityLabel="Message"
          />
        </Animated.View>

        <View style={styles.buttonSlot}>
          {busy ? <Animated.View style={[styles.pulse, { borderColor: accent }, pulseStyle]} /> : null}
          <AnimatedPressable
            {...pressHandlers}
            onPress={busy ? stop : send}
            disabled={!busy && !canSend}
            style={[styles.button, buttonStyle, canSend && { boxShadow: depth.glow(accent, 20, 0.6) }]}
            accessibilityRole="button"
            accessibilityLabel={busy ? 'Stop reply' : 'Send message'}
            accessibilityState={{ disabled: !busy && !canSend }}
          >
            {busy ? (
              <View style={[styles.button, styles.stop]}>
                <View style={styles.stopIcon} />
              </View>
            ) : (
              <LinearGradient
                colors={canSend ? [lighten(accent, 0.25), accent, darken(accent, 0.25)] : [colors.surfaceRaised, colors.surfaceRaised]}
                start={{ x: 0.2, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={[styles.button, styles.center]}
              >
                <Text style={styles.arrow}>↑</Text>
              </LinearGradient>
            )}
          </AnimatedPressable>
        </View>
      </View>
    </View>
  );
}

const SIZE = 44;

/** The shell draws its own accent focus glow, so drop the browser's default outline (web-only CSS value). */
const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderBright,
    backgroundColor: Platform.OS === 'android' ? withAlpha(colors.bgElevated, 0.96) : withAlpha(colors.bg, 0.55),
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.sm + 2,
  },
  inputShell: {
    flex: 1,
    backgroundColor: withAlpha(colors.surface, 0.85),
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  input: {
    ...font.body,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingTop: 11,
    paddingBottom: 11,
    maxHeight: 140,
  },
  buttonSlot: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  arrow: { color: '#fff', fontSize: 21, fontWeight: '800' },
  stop: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderBright,
  },
  stopIcon: { width: 14, height: 14, borderRadius: 3, backgroundColor: colors.text },
  pulse: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2 },
});
