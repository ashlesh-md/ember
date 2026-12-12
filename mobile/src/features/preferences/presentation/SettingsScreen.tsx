import Constants from 'expo-constants';
import { ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, font, spacing } from '@/shared/ui/theme';

import { usePreferences } from './hooks';
import { HELPLINE_DIRECTORY, WhatEmberIs } from './components/WhatEmberIs';
import { shared, ToggleRow } from './components/ui';
import { usePreferencesModule } from './PreferencesModuleContext';

/** UX spec 3.8. Account and export arrive with sign-in (PRD F3). */
export function SettingsScreen() {
  const { service } = usePreferencesModule();
  const prefs = usePreferences();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Section title="Chat">
        <ToggleRow
          title="Romantic chats"
          description="Characters can be affectionate if you lead there. Nothing sexual, ever."
          value={prefs.romance}
          onChange={(v) => service.update('romance', v)}
        />
      </Section>

      <Section title="Wellbeing">
        <ToggleRow
          title="Break reminders"
          description="A gentle nudge after an hour of chatting."
          value={prefs.breakReminders}
          onChange={(v) => service.update('breakReminders', v)}
        />
        <Text style={[shared.link, styles.row]} accessibilityRole="link" onPress={() => void Linking.openURL(HELPLINE_DIRECTORY)}>
          Find a helpline
        </Text>
      </Section>

      <Section title="Privacy">
        <ToggleRow
          title="Share anonymous usage data"
          description="Helps us fix problems. Never includes what you write."
          value={prefs.analyticsConsent}
          onChange={(v) => service.update('analyticsConsent', v)}
        />
      </Section>

      <Section title="What Ember is">
        <WhatEmberIs />
      </Section>

      <Text style={styles.version}>Ember {Constants.expoConfig?.version ?? ''}</Text>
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
  version: { ...font.caption, color: colors.textFaint, textAlign: 'center' },
});
