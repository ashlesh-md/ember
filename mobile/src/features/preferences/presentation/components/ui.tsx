import { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { AppLanguage, LANGUAGES } from '@/shared/domain/language';
import { useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

/** Small building blocks shared by onboarding and settings. */

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => {
        haptics.select();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.primary, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function ToggleRow({
  title,
  description,
  value,
  onChange,
}: {
  title: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.toggleTitle}>{title}</Text>
        <Text style={styles.toggleDescription}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={(v) => {
          haptics.select();
          onChange(v);
        }}
        trackColor={{ true: colors.primary, false: colors.border }}
        accessibilityLabel={title}
        accessibilityHint={description}
      />
    </View>
  );
}

export function InfoCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{children}</Text>
    </View>
  );
}

/** English / हिन्दी. Each option is written in its own language so anyone can find theirs. */
export function LanguagePicker({ value, onChange }: { value: AppLanguage; onChange: (language: AppLanguage) => void }) {
  const t = useT();
  return (
    <View style={styles.languages} accessibilityRole="radiogroup" accessibilityLabel={t('language.title')}>
      {LANGUAGES.map((language) => {
        const selected = language === value;
        return (
          <Pressable
            key={language}
            onPress={() => {
              haptics.select();
              onChange(language);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.language, selected && styles.languageSelected]}
          >
            <Text style={[styles.languageText, selected && styles.languageTextSelected]}>{t(`language.${language}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const shared = StyleSheet.create({
  title: { ...font.title, color: colors.text },
  body: { ...font.body, color: colors.textMuted },
  link: { ...font.body, color: colors.primary, fontWeight: '600' },
});

const styles = StyleSheet.create({
  primary: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
  },
  primaryText: { ...font.heading, color: colors.bg },
  disabled: { opacity: 0.35 },
  pressed: { transform: [{ scale: 0.98 }] },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: { ...font.heading, color: colors.text },
  toggleDescription: { ...font.caption, color: colors.textMuted },
  card: {
    backgroundColor: withAlpha(colors.surface, 0.9),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  cardTitle: { ...font.heading, color: colors.text },
  languages: { flexDirection: 'row', gap: spacing.sm },
  language: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: withAlpha(colors.surface, 0.9),
  },
  languageSelected: { borderColor: colors.primary, backgroundColor: withAlpha(colors.primary, 0.18) },
  languageText: { ...font.heading, color: colors.textMuted },
  languageTextSelected: { color: colors.text },
  cardBody: { ...font.body, color: colors.textMuted },
});
