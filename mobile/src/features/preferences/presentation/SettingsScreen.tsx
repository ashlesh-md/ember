import Constants from 'expo-constants';
import { ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/shared/i18n';
import { colors, font, spacing } from '@/shared/ui/theme';

import { usePreferences } from './hooks';
import { HELPLINE_DIRECTORY, WhatEmberIs } from './components/WhatEmberIs';
import { LanguagePicker, shared, ToggleRow } from './components/ui';
import { usePreferencesModule } from './PreferencesModuleContext';

/** UX spec 3.8. Account and export arrive with sign-in (PRD F3). */
export function SettingsScreen() {
  const { service } = usePreferencesModule();
  const prefs = usePreferences();
  const t = useT();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Section title={t('language.title')}>
        <LanguagePicker value={prefs.language} onChange={(language) => service.setLanguage(language)} />
        <Text style={styles.hint}>{t('language.description')}</Text>
      </Section>

      <Section title={t('settings.chat')}>
        <ToggleRow
          title={t('settings.romance')}
          description={t('settings.romanceBody')}
          value={prefs.romance}
          onChange={(v) => service.update('romance', v)}
        />
      </Section>

      <Section title={t('settings.wellbeing')}>
        <ToggleRow
          title={t('settings.breaks')}
          description={t('settings.breaksBody')}
          value={prefs.breakReminders}
          onChange={(v) => service.update('breakReminders', v)}
        />
        <Text style={[shared.link, styles.row]} accessibilityRole="link" onPress={() => void Linking.openURL(HELPLINE_DIRECTORY)}>
          {t('common.findHelpline')}
        </Text>
      </Section>

      <Section title={t('settings.privacy')}>
        <ToggleRow
          title={t('settings.analytics')}
          description={t('settings.analyticsBody')}
          value={prefs.analyticsConsent}
          onChange={(v) => service.update('analyticsConsent', v)}
        />
      </Section>

      <Section title={t('settings.whatEmberIs')}>
        <WhatEmberIs />
      </Section>

      <Text style={styles.version}>{t('settings.version', { version: Constants.expoConfig?.version ?? '' })}</Text>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: spacing.xxl * 2 },
  section: { gap: spacing.xs },
  sectionTitle: { ...font.tiny, color: colors.textFaint, textTransform: 'uppercase' },
  row: { paddingVertical: spacing.md },
  hint: { ...font.caption, color: colors.textMuted, paddingTop: spacing.sm },
  version: { ...font.caption, color: colors.textFaint, textAlign: 'center' },
});
