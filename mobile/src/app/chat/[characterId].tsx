import { FlashList } from '@shopify/flash-list';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { selectCharacter, useCharactersStore } from '@/features/characters/charactersStore';
import { selectConversation, useChatStore } from '@/features/chat/chatStore';
import { chatService } from '@/features/chat/ChatService';
import { Composer } from '@/features/chat/components/Composer';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { ChatMessage, isInFlight } from '@/features/chat/model';
import { useVoiceReplies } from '@/features/chat/useVoiceReplies';
import { Avatar } from '@/ui/Avatar';
import { ConnectionBanner } from '@/ui/ConnectionBanner';
import { colors, font, radius, spacing, withAlpha } from '@/ui/theme';

export default function ChatScreen() {
  const { characterId } = useLocalSearchParams<{ characterId: string }>();
  const character = useCharactersStore(selectCharacter(characterId));
  const catalogStatus = useCharactersStore((s) => s.status);

  // Deep link / cold start straight into a chat: the catalog may not be loaded yet.
  useEffect(() => {
    if (!character && catalogStatus === 'idle') void useCharactersStore.getState().load();
  }, [character, catalogStatus]);
  const conversation = useChatStore(selectConversation(characterId));
  const messages = conversation?.messages;
  const busy = !!messages?.some(isInFlight);
  const { voiceEnabled, toggleVoice } = useVoiceReplies(messages);

  useEffect(() => {
    if (character) chatService.ensureConversation(character.id, character.greeting);
  }, [character]);

  const onSend = useCallback((text: string) => chatService.send(characterId, text), [characterId]);
  const onStop = useCallback(() => chatService.cancel(characterId), [characterId]);
  const onRetry = useCallback((messageId: string) => chatService.retry(characterId, messageId), [characterId]);

  const confirmReset = () => {
    const reset = () => {
      chatService.cancel(characterId);
      useChatStore.getState().clear(characterId);
      if (character) chatService.ensureConversation(character.id, character.greeting);
    };
    if (Platform.OS === 'web') return reset();
    Alert.alert('Start over?', 'This clears the conversation on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: reset },
    ]);
  };

  const accent = character?.accent_color ?? colors.primary;
  const lastId = messages?.[messages.length - 1]?.id;

  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <MessageBubble message={item} accent={accent} canRetry={item.id === lastId} onRetry={onRetry} />
    ),
    [accent, lastId, onRetry],
  );

  if (!character) {
    return (
      <View style={styles.center}>
        {catalogStatus === 'idle' || catalogStatus === 'loading' ? (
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
              <Avatar emoji={character.avatar_emoji} color={accent} size={34} />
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
              <Pressable onPress={confirmReset} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear conversation" style={styles.chip}>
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
        <Composer accent={accent} busy={busy} onSend={onSend} onStop={onStop} />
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
