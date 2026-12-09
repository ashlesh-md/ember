import { StyleSheet, Text, View } from 'react-native';

import { selectConnection, useChatStore } from '@/features/chat/chatStore';

import { colors, font, spacing } from './theme';

/** Thin banner shown only when the realtime connection is not healthy. */
export function ConnectionBanner() {
  const state = useChatStore(selectConnection);
  if (state === 'open' || state === 'idle') return null;

  const label = state === 'connecting' ? 'Connecting…' : state === 'reconnecting' ? 'Reconnecting…' : 'Offline';
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.warning, paddingVertical: spacing.xs, alignItems: 'center' },
  text: { ...font.tiny, color: '#2A1B00' },
});
