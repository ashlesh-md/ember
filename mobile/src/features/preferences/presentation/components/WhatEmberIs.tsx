import { Linking, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/shared/i18n';
import { spacing } from '@/shared/ui/theme';

import { InfoCard, shared } from './ui';

export const HELPLINE_DIRECTORY = 'https://findahelpline.com';

/** PRD FR-1.10: what Ember is, in plain words. Used in onboarding and settings. */
export function WhatEmberIs() {
  const t = useT();
  return (
    <View style={styles.list}>
      <InfoCard title={t('about.aiTitle')}>{t('about.aiBody')}</InfoCard>
      <InfoCard title={t('about.wrongTitle')}>{t('about.wrongBody')}</InfoCard>
      <InfoCard title={t('about.helpTitle')}>
        {t('about.helpBody')}{' '}
        <Text style={shared.link} accessibilityRole="link" onPress={() => void Linking.openURL(HELPLINE_DIRECTORY)}>
          {t('common.findHelpline')}
        </Text>
      </InfoCard>
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
