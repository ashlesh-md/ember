import { FlashList } from '@shopify/flash-list';
import { Stack } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatMessage } from '@/domain/entities/Conversation';

import { Avatar } from '../components/Avatar';
import { Composer } from '../components/Composer';
import { ConnectionBanner } from '../components/ConnectionBanner';
import { MessageBubble } from '../components/MessageBubble';
import { useChatActions, useConversation, useIsReplying } from '../hooks/chat';
import { useCharacter } from '../hooks/queries';
import { useVoiceReplies } from '../hooks/useVoiceReplies';
import { colors, font, radius, spacing, withAlpha } from '../theme/theme';

export function ChatScreen({ characterId }: { characterId: string }) {
  // Server state (TanStack Query): works for deep links too, since the query loads on demand.
  const { data: character, isPending } = useCharacter(characterId);
  // Client state (Zustand): this conversation only.
  const conversation = useConversation(characterId);
  const busy = useIsReplying(characterId);
  const actions = useChatActions(character);
  const messages = conversation?.messages;
  const { voiceEnabled, toggleVoice } = useVoiceReplies(messages);

  useEffect(() => {
    actions.start();
  }, [actions]);

  const accent = character?.accentColor ?? colors.primary;
  const lastId = messages?.[messages.length - 1]?.id;
  const { retry } = actions;

  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <MessageBubble message={item} accent={accent} canRetry={item.id === lastId} onRetry={retry} />
    ),
    [accent, lastId, retry],
  );

  const confirmClear = () => {
    if (Platform.OS === 'web') return actions.clear();
    Alert.alert('Start over?', 'This clears the conversation on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: actions.clear },
    ]);
  };

  if (!character) {
    return (
      <View style={styles.center}>
        {isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Text style={styles.muted}>Character not found.</Text>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <View style={styles.headerTitle}>
              <Avatar emoji={character.avatarEmoji} color={accent} size={34} />
              <View>
                <Text style={styles.name}>{character.name}</Text>
                <Text style={[styles.status, busy && { color: accent }]}>{busy ? 'typing…' : 'online'}</Text>
              </View>
            </View>
          ),
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                onPress={toggleVoice}
                hitSlop={8}
                accessibilityRole="switch"
                accessibilityState={{ checked: voiceEnabled }}
                accessibilityLabel="Read replies aloud"
                style={[styles.chip, voiceEnabled && { backgroundColor: withAlpha(accent, 0.25), borderColor: accent }]}
              >
                <Text style={styles.chipText}>{voiceEnabled ? '🔊' : '🔈'}</Text>
              </Pressable>
              <Pressable
                onPress={confirmClear}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear conversation"
                style={styles.chip}
              >
                <Text style={styles.chipText}>↺</Text>
              </Pressable>
            </View>
          ),
        }}
      />
      <ConnectionBanner />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
      >
        <FlashList
          data={messages ?? []}
          renderItem={renderItem}
          keyExtractor={(m) => m.id}
          getItemType={(m) => m.role}
          maintainVisibleContentPosition={{
            startRenderingFromBottom: true,
            autoscrollToBottomThreshold: 0.2,
            animateAutoScrollToBottom: true,
          }}
          contentContainerStyle={styles.listContent}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
        />
        <Composer accent={accent} busy={busy} onSend={actions.send} onStop={actions.cancel} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  muted: { ...font.caption, color: colors.textMuted },
  listContent: { paddingVertical: spacing.md },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...font.heading, color: colors.text },
  status: { ...font.caption, color: colors.textFaint },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: { fontSize: 16, color: colors.text },
});
