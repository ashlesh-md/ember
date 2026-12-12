import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { ReportReason } from '../../domain/ports';
import { Sheet } from './Sheet';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harmful', label: 'Harmful or unsafe' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'hateful', label: 'Hateful' },
  { value: 'wrong', label: 'Wrong or misleading' },
  { value: 'other', label: 'Something else' },
];

/** PRD FR-1.4: why is this reply being reported? */
export function ReportSheet({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: ReportReason, note: string) => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');

  const reset = () => {
    setReason(null);
    setNote('');
  };
  const close = () => {
    reset();
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title="Report this reply">
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {REASONS.map((r) => {
          const selected = r.value === reason;
          return (
            <Pressable
              key={r.value}
              onPress={() => {
                haptics.select();
                setReason(r.value);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Anything else we should know? (optional)"
        placeholderTextColor={colors.textFaint}
        maxLength={500}
        multiline
        style={styles.note}
        accessibilityLabel="Optional note"
      />
      <Pressable
        onPress={() => {
          if (!reason) return;
          onSubmit(reason, note.trim());
          reset();
        }}
        disabled={!reason}
        accessibilityRole="button"
        accessibilityState={{ disabled: !reason }}
        style={[styles.submit, !reason && styles.disabled]}
      >
        <Text style={styles.submitText}>Report</Text>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  chipSelected: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.15) },
  chipText: { ...font.caption, color: colors.textMuted, fontWeight: '600' },
  chipTextSelected: { color: colors.text },
  note: {
    ...font.body,
    color: colors.text,
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    textAlignVertical: 'top',
  },
  submit: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.md },
  submitText: { ...font.heading, color: '#FFFFFF' },
  disabled: { opacity: 0.35 },
});
