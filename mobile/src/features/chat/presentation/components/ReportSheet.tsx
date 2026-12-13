import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { ReportReason } from '../../domain/ports';
import { Sheet } from './Sheet';

const REASONS: readonly ReportReason[] = ['harmful', 'sexual', 'hateful', 'wrong', 'other'];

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
  const t = useT();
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
    <Sheet visible={visible} onClose={close} title={t('report.title')}>
      <View style={styles.reasons} accessibilityRole="radiogroup">
        {REASONS.map((r) => {
          const selected = r === reason;
          return (
            <Pressable
              key={r}
              onPress={() => {
                haptics.select();
                setReason(r);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{t(`report.reasons.${r}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={t('report.notePlaceholder')}
        placeholderTextColor={colors.textFaint}
        maxLength={500}
        multiline
        style={styles.note}
        accessibilityLabel={t('report.noteLabel')}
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
        <Text style={styles.submitText}>{t('report.submit')}</Text>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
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
  submit: {
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  submitText: { ...font.heading, color: '#FFFFFF' },
  disabled: { opacity: 0.35 },
});
