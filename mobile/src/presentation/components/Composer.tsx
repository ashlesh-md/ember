import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, font, radius, spacing } from '../theme/theme';

interface Props {
  accent: string;
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

const MAX_LEN = 2000;

export function Composer({ accent, busy, onSend, onStop }: Props) {
  const [text, setText] = useState('');
  const canSend = !busy && text.trim().length > 0;

  const send = () => {
    if (!canSend) return;
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onSend(text);
    setText('');
  };

  return (
    <View style={styles.bar}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Message…"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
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
      {busy ? (
        <Pressable
          onPress={onStop}
          style={[styles.button, styles.stop]}
          accessibilityRole="button"
          accessibilityLabel="Stop reply"
        >
          <View style={styles.stopIcon} />
        </Pressable>
      ) : (
        <Pressable
          onPress={send}
          disabled={!canSend}
          style={[styles.button, { backgroundColor: canSend ? accent : colors.surfaceRaised }]}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend }}
        >
          <Text style={styles.arrow}>↑</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  input: {
    flex: 1,
    ...font.body,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: 10,
    paddingBottom: 10,
    maxHeight: 140,
  },
  button: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  arrow: { color: '#fff', fontSize: 20, fontWeight: '800' },
  stop: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  stopIcon: { width: 14, height: 14, borderRadius: 3, backgroundColor: colors.text },
});
