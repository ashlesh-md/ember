import { FlashList } from '@shopify/flash-list';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Character, useCharacter, voicePersonaFor } from '@/features/characters';
import { ChatMessage } from '../domain/Conversation';

import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { Composer } from './components/Composer';
import { ConnectionBanner } from './components/ConnectionBanner';
import { MessageBubble } from './components/MessageBubble';
import { Orb } from '@/shared/ui/components/Orb';
import { VoiceWave } from '@/shared/ui/components/VoiceWave';
import { haptics } from '@/shared/ui/haptics';
import { useChatActions, useConversation, useIsReplying } from './hooks/chat';
import { useReplyHaptics } from './hooks/useReplyHaptics';
import { useVoice } from './hooks/useVoice';
import { Entrance } from '@/shared/ui/motion/Entrance';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

export function ChatScreen({ characterId }: { characterId: string }) {
  // Server state (TanStack Query): works for deep links too, since the query loads on demand.
  const { data: character, isPending } = useCharacter(characterId);
  // Client state (Zustand): this conversation only.
  const conversation = useConversation(characterId);
  const busy = useIsReplying(characterId);
  const actions = useChatActions(character);
  const messages = conversation?.messages;
  useReplyHaptics(messages);

  // Only messages created after the screen opened animate in (and get narrated); history appears instantly.
  const [openedAt] = useState(Date.now);
  const { voiceEnabled, toggleVoice, speakingId, speakMessage } = useVoice(messages, voicePersonaFor(characterId), openedAt);
  const speaking = speakingId !== undefined;

  useEffect(() => {
    actions.start();
  }, [actions]);

  const accent = character?.accentColor ?? colors.primary;
  const lastId = messages?.[messages.length - 1]?.id;
  const lastReplyId = messages?.findLast((m) => m.role === 'assistant')?.id;
  const { retry } = actions;

  const renderItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <MessageBubble
        message={item}
        accent={accent}
        canRetry={item.id === lastId}
        animate={item.createdAt >= openedAt}
        onRetry={retry}
        speaking={item.id === speakingId}
        showListen={item.id === lastReplyId || item.id === speakingId}
        onSpeak={speakMessage}
      />
    ),
    [accent, lastId, lastReplyId, retry, openedAt, speakingId, speakMessage],
  );

  const onToggleVoice = () => {
    haptics.select();
    toggleVoice();
  };

  const confirmClear = () => {
    haptics.warning();
    if (Platform.OS === 'web') return actions.clear();
    Alert.alert('Start over?', 'This clears the conversation on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: actions.clear },
    ]);
  };

  if (!character) {
    return (
      <View style={styles.center}>
        {isPending ? <ActivityIndicator color={colors.text} /> : <Text style={styles.muted}>Character not found.</Text>}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AuroraBackground tints={[accent, accent]} intensity={0.75} />
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <Stack.Screen
          options={{
            headerStyle: { backgroundColor: colors.bg },
            headerTitle: () => (
              <View style={styles.headerTitle}>
                <Orb emoji={character.avatarEmoji} color={accent} size={34} active={busy || speaking} orbit={false} />
                <View>
                  <Text style={styles.name}>{character.name}</Text>
                  <Text style={[styles.status, (busy || speaking) && { color: accent }]}>
                    {speaking ? 'speaking…' : busy ? 'typing…' : voiceEnabled ? 'voice on' : 'online'}
                  </Text>
                </View>
              </View>
            ),
            headerRight: () => (
              <View style={styles.headerActions}>
                <Pressable
                  onPress={onToggleVoice}
                  hitSlop={8}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: voiceEnabled }}
                  accessibilityLabel="Voice mode: read replies aloud as they arrive"
                  style={[styles.chip, voiceEnabled && { backgroundColor: withAlpha(accent, 0.18), borderColor: withAlpha(accent, 0.7) }]}
                >
                  <VoiceWave color={voiceEnabled ? accent : colors.textFaint} active={speaking} />
                  {voiceEnabled ? null : <View style={styles.chipSlash} />}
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
            ListHeaderComponent={<Hero character={character} busy={busy} speaking={speaking} />}
            maintainVisibleContentPosition={{
              startRenderingFromBottom: true,
              autoscrollToBottomThreshold: 0.2,
              animateAutoScrollToBottom: true,
            }}
            contentContainerStyle={styles.listContent}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
          <Composer accent={accent} busy={busy} onSend={actions.send} onStop={actions.cancel} />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/** The character, front and centre, at the top of the conversation. */
function Hero({ character, busy, speaking }: { character: Character; busy: boolean; speaking: boolean }) {
  const accent = character.accentColor;
  return (
    <Entrance variant="deal" style={styles.hero}>
      <Orb emoji={character.avatarEmoji} color={accent} size={96} active={busy || speaking} />
      <Text style={styles.heroName}>{character.name}</Text>
      <Text style={styles.heroTagline}>{character.tagline}</Text>
      <View style={styles.tags}>
        {character.tags.map((t) => (
          <Text
            key={t}
            style={[styles.tag, { color: accent, borderColor: withAlpha(accent, 0.35), backgroundColor: withAlpha(accent, 0.1) }]}
          >
            {t}
          </Text>
        ))}
      </View>
    </Entrance>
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
  chipSlash: { position: 'absolute', width: 2, height: 22, borderRadius: 1, backgroundColor: colors.textMuted, transform: [{ rotate: '-45deg' }] },
  hero: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xxl, paddingBottom: spacing.xl, paddingHorizontal: spacing.xl },
  heroName: { ...font.title, color: colors.text, marginTop: spacing.lg },
  heroTagline: { ...font.body, color: colors.textMuted, textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.xs },
  tag: { ...font.tiny, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 3, overflow: 'hidden' },
});
