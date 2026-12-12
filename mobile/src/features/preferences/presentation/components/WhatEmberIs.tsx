import { Linking, StyleSheet, Text, View } from 'react-native';

import { spacing } from '@/shared/ui/theme';

import { InfoCard, shared } from './ui';

export const HELPLINE_DIRECTORY = 'https://findahelpline.com';

/** PRD FR-1.10: what Ember is, in plain words. Used in onboarding and settings. */
export function WhatEmberIs() {
  return (
    <View style={styles.list}>
      <InfoCard title="Characters are AI">
        Every character in Ember is an AI. They’re here to keep you company, but they aren’t people.
      </InfoCard>
      <InfoCard title="They can be wrong, and they’re not therapists">
        Characters can make mistakes and can’t give medical, legal or financial advice.
      </InfoCard>
      <InfoCard title="Real help is one tap away">
        If you’re struggling, talking to someone you trust or a helpline can help.{' '}
        <Text style={shared.link} accessibilityRole="link" onPress={() => void Linking.openURL(HELPLINE_DIRECTORY)}>
          Find a helpline
        </Text>
      </InfoCard>
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
