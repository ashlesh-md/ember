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

import { VoiceWave } from '@/shared/ui/components/VoiceWave';
import { useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { colors, darken, font, lighten, mix, motion, readableOn, spacing, withAlpha } from '@/shared/ui/theme';

import { SpeechInput } from '../../domain/speech';
import { useDictation } from '../hooks/useDictation';

interface Props {
  accent: string;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Editing the last message (PRD FR-4.3): its text moves into the field. */
  editing?: { messageId: string; text: string } | null;
  onCancelEdit?: () => void;
  /** The device recogniser: shows the hold-to-talk mic when there's nothing to send (PRD FR-5.1). */
  speech?: SpeechInput;
  /** Recogniser locale, e.g. `en-US`. */
  speechLang?: string;
  /** Opens hands-free conversation mode (FR-5.2). */
  onConversation?: () => void;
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
export function Composer({
  accent,
  busy,
  onSend,
  onStop,
  editing,
  onCancelEdit,
  speech,
  speechLang = 'en-US',
  onConversation,
}: Props) {
  const t = useT();
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  // Dictation appends to whatever was already typed when the hold began.
  const dictationBase = useRef('');
  const dictation = useDictation(speech, speechLang, (heard) => {
    const base = dictationBase.current;
    setText(heard ? (base ? `${base.trimEnd()} ${heard}` : heard) : base);
  });
  const holdToTalk = () => {
    haptics.select();
    dictationBase.current = text;
    void dictation.begin();
  };

  // Starting an edit puts the old text in the field; ending one any way (✕, Android back) empties it.
  // Adjusting state during render, not in an effect.
  const [seenEdit, setSeenEdit] = useState(editing);
  if (editing !== seenEdit) {
    setSeenEdit(editing);
    setText(editing ? editing.text : '');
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
  const showMic = dictation.available && !busy && !canSend && !editing;
  const listening = dictation.listening;
  const reduceMotion = useReducedMotion();

  const ready = useSharedValue(0);
  const pressed = useSharedValue(0);
  const focus = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    ready.value = withSpring(canSend || busy || showMic ? 1 : 0, motion.spring);
  }, [canSend, busy, showMic, ready]);

  useEffect(() => {
    focus.value = withTiming(focused || listening ? 1 : 0, { duration: 200 });
  }, [focused, listening, focus]);

  useEffect(() => {
    if (!(busy || listening) || reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1);
    return () => cancelAnimation(pulse);
  }, [busy, listening, reduceMotion, pulse]);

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
    transform: [
      {
        scale: interpolate(ready.value, [0, 1], [0.86, 1]) - pressed.value * 0.08,
      },
    ],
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
          <Text style={[styles.editingText, { color: accent }]}>{t('composer.editing')}</Text>
          <Pressable onPress={cancelEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('composer.cancelEdit')}>
            <Text style={styles.editingClose}>✕</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.row}>
        {onConversation && dictation.available ? (
          <Pressable
            onPress={() => {
              haptics.select();
              onConversation();
            }}
            hitSlop={6}
            style={[
              styles.talk,
              {
                borderColor: withAlpha(accent, 0.45),
                backgroundColor: withAlpha(accent, 0.12),
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('composer.talk')}
            accessibilityHint={t('composer.talkHint')}
          >
            <VoiceWave color={accent} active={false} height={16} />
          </Pressable>
        ) : null}
        <Animated.View
          style={[
            styles.pill,
            pillStyle,
            focused && {
              boxShadow: `0px 0px 22px -6px ${withAlpha(accent, 0.55)}`,
            },
          ]}
        >
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onContentSizeChange={(e) =>
              setInputHeight(Math.min(MAX_INPUT, Math.max(MIN_INPUT, Math.round(e.nativeEvent.contentSize.height))))
            }
            placeholder={
              busy
                ? t('composer.replying')
                : listening
                  ? t('composer.listening')
                  : dictation.hint
                    ? t('composer.holdMic')
                    : t('composer.message')
            }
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
                    const ev = e.nativeEvent as unknown as {
                      key: string;
                      shiftKey?: boolean;
                    };
                    if (ev.key === 'Enter' && !ev.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }
                : undefined
            }
            accessibilityLabel={t('composer.message')}
          />

          <View style={styles.buttonSlot}>
            {busy || listening ? <Animated.View style={[styles.pulse, { borderColor: accent }, pulseStyle]} /> : null}
            {showMic ? (
              <AnimatedPressable
                onPressIn={holdToTalk}
                onPressOut={dictation.end}
                hitSlop={8}
                style={[styles.button, buttonStyle]}
                accessibilityRole="button"
                accessibilityLabel={t('composer.holdToTalk')}
                accessibilityHint={t('composer.holdToTalkHint')}
                accessibilityState={{ busy: listening }}
              >
                <LinearGradient
                  colors={listening ? [lighten(accent, 0.15), darken(accent, 0.1)] : [colors.surfaceRaised, colors.surfaceRaised]}
                  style={styles.fill}
                >
                  <MicGlyph color={listening ? readableOn(accent) : colors.text} />
                </LinearGradient>
              </AnimatedPressable>
            ) : (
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
                style={[
                  styles.button,
                  buttonStyle,
                  canSend && {
                    boxShadow: `0px 4px 14px -4px ${withAlpha(accent, 0.8)}`,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={busy ? t('composer.stop') : t('composer.send')}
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
            )}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

/** A microphone drawn with views: capsule, cradle and stand. */
function MicGlyph({ color }: { color: string }) {
  return (
    <View style={styles.mic} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.micHead, { backgroundColor: color }]} />
      <View style={[styles.micCradle, { borderColor: color }]} />
      <View style={[styles.micStem, { backgroundColor: color }]} />
    </View>
  );
}

/** The pill draws its own focus state, so drop the browser's default outline (web-only CSS value). */
const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

const styles = StyleSheet.create({
  editing: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
  },
  editingText: { ...font.caption, fontWeight: '700' },
  editingClose: { ...font.body, color: colors.textMuted },
  wrap: {
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: Platform.OS === 'android' ? withAlpha(colors.bg, 0.96) : withAlpha(colors.bg, 0.4),
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  talk: {
    width: BUTTON + 12,
    height: BUTTON + 12,
    borderRadius: (BUTTON + 12) / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mic: { alignItems: 'center', width: 16, height: 20 },
  micHead: { width: 8, height: 12, borderRadius: 4 },
  micCradle: {
    position: 'absolute',
    top: 5,
    width: 14,
    height: 10,
    borderWidth: 2,
    borderTopWidth: 0,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
  },
  micStem: { width: 2, height: 5, marginTop: 3 },
  pill: {
    flex: 1,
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
  buttonSlot: {
    width: BUTTON,
    height: BUTTON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    overflow: 'hidden',
  },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  idle: { backgroundColor: colors.surfaceRaised },
  arrow: { fontSize: 19, fontWeight: '800', marginTop: -1 },
  stop: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderBright,
    borderRadius: BUTTON / 2,
  },
  stopIcon: {
    width: 12,
    height: 12,
    borderRadius: 3,
    backgroundColor: colors.text,
  },
  pulse: {
    position: 'absolute',
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    borderWidth: 2,
  },
});
