import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/shared/i18n';
import { colors, font, radius, spacing } from '@/shared/ui/theme';

/** PRD FR-1.6, UX spec 3.3: an inline row, not a modal. */
export function BreakReminder({ onDismiss, onLessOften }: { onDismiss: () => void; onLessOften: () => void }) {
  const t = useT();
  return (
    <View style={styles.row} accessibilityRole="summary">
      <Text style={styles.text}>{t('breakReminder.body')}</Text>
      <View style={styles.actions}>
        <Pressable onPress={onDismiss} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.action}>{t('common.thanks')}</Text>
        </Pressable>
        <Pressable onPress={onLessOften} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.action, styles.secondary]}>{t('breakReminder.turnOff')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginHorizontal: spacing.lg,
    marginVertical: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  text: { ...font.caption, color: colors.textMuted },
  actions: { flexDirection: 'row', gap: spacing.lg },
  action: { ...font.caption, color: colors.text, fontWeight: '700' },
  secondary: { color: colors.textMuted, fontWeight: '600' },
});
