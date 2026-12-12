import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptics } from '@/shared/ui/haptics';
import { colors, darken, font, lighten, mix, motion, readableOn, spacing, withAlpha } from '@/shared/ui/theme';

interface Props {
  accent: string;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Editing the last message (PRD FR-4.3): its text moves into the field. */
  editing?: { messageId: string; text: string } | null;
  onCancelEdit?: () => void;
}

const MAX_LEN = 2000;
const BUTTON = 36;
/** One line of text plus padding; the field grows from here up to MAX_INPUT. */
const LINE = 22;
const MIN_INPUT = LINE;
const MAX_INPUT = LINE * 6;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * One frosted pill holding the text field and the send button, like the
 * message bars people already know. It starts one line tall and grows with
 * the text. The button fills with the character's colour when there is
 * something to send, and becomes a pulsing stop button while they reply.
 */
export function Composer({ accent, busy, onSend, onStop, editing, onCancelEdit }: Props) {
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  // Starting an edit puts the old text in the field (adjusting state during render, not in an effect).
  const [seenEdit, setSeenEdit] = useState(editing);
  if (editing !== seenEdit) {
    setSeenEdit(editing);
    if (editing) setText(editing.text);
  }
  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const cancelEdit = () => {
    haptics.select();
    setText('');
    onCancelEdit?.();
  };
  const [focused, setFocused] = useState(false);
  const [inputHeight, setInputHeight] = useState(MIN_INPUT);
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
    focus.value = withTiming(focused ? 1 : 0, { duration: 200 });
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
    setInputHeight(MIN_INPUT);
  };

  const stop = () => {
    haptics.stop();
    onStop();
  };

  // The pill picks up a wash of the character's colour while focused.
  const focusBorder = withAlpha(accent, 0.6);
  const focusFill = mix(accent, colors.surface, 0.9);
  const pillStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.value, [0, 1], [colors.border, focusBorder]),
    backgroundColor: interpolateColor(focus.value, [0, 1], [colors.surface, focusFill]),
  }));

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ready.value, [0, 1], [0.6, 1]),
    transform: [{ scale: interpolate(ready.value, [0, 1], [0.86, 1]) - pressed.value * 0.08 }],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: (1 - pulse.value) * 0.55,
    transform: [{ scale: 1 + pulse.value * 0.6 }],
  }));

  return (
    <View style={styles.wrap}>
      <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={[withAlpha(colors.bg, 0), withAlpha(colors.bg, 0.85)]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {editing ? (
        <View style={styles.editing}>
          <Text style={[styles.editingText, { color: accent }]}>Editing your message</Text>
          <Pressable onPress={cancelEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel editing">
            <Text style={styles.editingClose}>✕</Text>
          </Pressable>
        </View>
      ) : null}
      <Animated.View style={[styles.pill, pillStyle, focused && { boxShadow: `0px 0px 22px -6px ${withAlpha(accent, 0.55)}` }]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onContentSizeChange={(e) =>
            setInputHeight(Math.min(MAX_INPUT, Math.max(MIN_INPUT, Math.round(e.nativeEvent.contentSize.height))))
          }
          placeholder={busy ? 'Replying…' : 'Message'}
          placeholderTextColor={colors.textFaint}
          selectionColor={accent}
          cursorColor={accent}
          style={[styles.input, { height: inputHeight }, webNoOutline]}
          multiline
          scrollEnabled={inputHeight >= MAX_INPUT}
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

        <View style={styles.buttonSlot}>
          {busy ? <Animated.View style={[styles.pulse, { borderColor: accent }, pulseStyle]} /> : null}
          <AnimatedPressable
            onPressIn={() => {
              pressed.value = withSpring(1, motion.spring);
            }}
            onPressOut={() => {
              pressed.value = withSpring(0, motion.springSoft);
            }}
            onPress={busy ? stop : send}
            disabled={!busy && !canSend}
            hitSlop={6}
            style={[styles.button, buttonStyle, canSend && { boxShadow: `0px 4px 14px -4px ${withAlpha(accent, 0.8)}` }]}
            accessibilityRole="button"
            accessibilityLabel={busy ? 'Stop reply' : 'Send message'}
            accessibilityState={{ disabled: !busy && !canSend }}
          >
            {busy ? (
              <View style={[styles.fill, styles.stop]}>
                <View style={styles.stopIcon} />
              </View>
            ) : canSend ? (
              <LinearGradient
                colors={[lighten(accent, 0.15), darken(accent, 0.1)]}
                start={{ x: 0.2, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={styles.fill}
              >
                <Text style={[styles.arrow, { color: readableOn(accent) }]}>↑</Text>
              </LinearGradient>
            ) : (
              <View style={[styles.fill, styles.idle]}>
                <Text style={[styles.arrow, { color: colors.textFaint }]}>↑</Text>
              </View>
            )}
          </AnimatedPressable>
        </View>
      </Animated.View>
    </View>
  );
}

/** The pill draws its own focus state, so drop the browser's default outline (web-only CSS value). */
const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

const styles = StyleSheet.create({
  editing: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  editingText: { ...font.caption, fontWeight: '700' },
  editingClose: { ...font.body, color: colors.textMuted },
  wrap: {
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: Platform.OS === 'android' ? withAlpha(colors.bg, 0.96) : withAlpha(colors.bg, 0.4),
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderRadius: (BUTTON + 12) / 2,
    paddingLeft: spacing.lg,
    paddingRight: 5,
    paddingVertical: 5,
    minHeight: BUTTON + 12,
  },
  input: {
    ...font.body,
    lineHeight: LINE,
    flex: 1,
    color: colors.text,
    paddingTop: 0,
    paddingBottom: 0,
    marginVertical: (BUTTON - LINE) / 2,
    marginRight: spacing.sm,
    textAlignVertical: 'center',
  },
  buttonSlot: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  button: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, overflow: 'hidden' },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  idle: { backgroundColor: colors.surfaceRaised },
  arrow: { fontSize: 19, fontWeight: '800', marginTop: -1 },
  stop: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.borderBright, borderRadius: BUTTON / 2 },
  stopIcon: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.text },
  pulse: { position: 'absolute', width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, borderWidth: 2 },
});
