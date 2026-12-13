import { FlashList, FlashListRef } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { router, Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Character, tagLabel, useCharacter, voicePersonaFor } from '@/features/characters';
import { usePreferences, useUpdatePreference } from '@/features/preferences';
import { ConversationLoop } from '../application/ConversationLoop';
import { ChatMessage, isInFlight, Rating } from '../domain/Conversation';
import { breakReminderDue, canEdit, canRegenerate } from '../domain/conversationRules';
import { RatingReason, ReportReason } from '../domain/ports';
import { useChatModule } from './ChatModuleContext';
import { ConversationMode } from './components/ConversationMode';
import { explainDenied } from './hooks/useDictation';

import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { BreakReminder } from './components/BreakReminder';
import { Composer } from './components/Composer';
import { ReportSheet } from './components/ReportSheet';
import { Sheet, SheetAction } from './components/Sheet';
import { ConnectionBanner } from './components/ConnectionBanner';
import { MessageBubble } from './components/MessageBubble';
import { Orb } from '@/shared/ui/components/Orb';
import { VoiceWave } from '@/shared/ui/components/VoiceWave';
import { haptics } from '@/shared/ui/haptics';
import { useChatActions, useConversation, useConversationActions, useIsReplying } from './hooks/chat';
import { useReplyHaptics } from './hooks/useReplyHaptics';
import { useStickToBottom } from './hooks/useStickToBottom';
import { useVoice } from './hooks/useVoice';
import { speechLocale } from '@/shared/domain/language';
import { useT } from '@/shared/i18n';
import { Entrance } from '@/shared/ui/motion/Entrance';
import { useBackHandler } from '@/shared/ui/useBackHandler';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

/** The time, refreshed once a minute: enough for the break reminder, cheap to render. */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** How long a report can be undone before it is sent (UX spec 3.2). */
const REPORT_UNDO_MS = 5000;

export function ChatScreen({ characterId, conversationId: requested }: { characterId: string; conversationId?: string }) {
  const t = useT();
  // Server state (TanStack Query): works for deep links too, since the query loads on demand.
  const { data: character, isPending } = useCharacter(characterId);

  // Which chat with this character is open (PRD FR-7.1): the one asked for, else the latest, else a new one.
  const { open } = useConversationActions();
  const [conversationId, setConversationId] = useState<string>();
  const current = useRef<string | undefined>(undefined);
  // Client state (Zustand): this conversation only.
  const conversation = useConversation(conversationId);
  const exists = conversation !== undefined;
  useEffect(() => {
    if (!character) return;
    // Re-runs when the catalog refetches (fresh greeting language), another chat is asked for,
    // or this one is deleted from the chat list (then the latest one opens instead).
    const id = open(character, requested ?? current.current);
    current.current = id;
    setConversationId(id);
  }, [character, requested, exists, open]);

  const busy = useIsReplying(conversationId);
  const actions = useChatActions(conversationId);
  const messages = conversation?.messages;
  useReplyHaptics(messages);

  // Only messages created after the screen opened animate in (and get narrated); history appears instantly.
  const [openedAt] = useState(Date.now);
  const prefs = usePreferences();
  const persona = voicePersonaFor(characterId, prefs.language);
  const { voiceEnabled, toggleVoice, speakingId, speakMessage, stopSpeaking, isSpeaking } = useVoice(messages, persona, openedAt);
  const speaking = speakingId !== undefined;

  // ----- voice input (PRD F5) -----
  const { speech } = useChatModule();
  const speechLang = speechLocale(prefs.language);
  // The loop outlives renders; it reaches the latest actions through this ref.
  const live = useRef({
    send: (_: string) => {},
    cancel: () => {},
    stopSpeaking,
  });
  const [loop] = useState(
    () =>
      new ConversationLoop({
        speech,
        lang: speechLang,
        send: (text) => live.current.send(text),
        cancelReply: () => live.current.cancel(),
        stopSpeaking: () => live.current.stopSpeaking(),
        clock: { now: () => Date.now() },
      }),
  );
  const talk = useSyncExternalStore(loop.subscribe, loop.getState);
  const lastMessage = messages?.[messages.length - 1];

  // Tell the loop when the character starts and stops talking. This runs after useVoice's
  // own effect, so isSpeaking() already includes a reply that just started narrating.
  useEffect(() => {
    const reply =
      lastMessage?.role === 'assistant'
        ? {
            createdAt: lastMessage.createdAt,
            finished: !isInFlight(lastMessage),
          }
        : undefined;
    loop.observe({ speaking: isSpeaking(), reply });
  }, [loop, lastMessage, speakingId, isSpeaking]);

  // A call or the app leaving the foreground pauses the conversation (TRD TR-26).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') loop.interrupt();
    });
    return () => {
      sub.remove();
      loop.close();
    };
  }, [loop]);

  const accent = character?.accentColor ?? colors.primary;
  const lastId = messages?.[messages.length - 1]?.id;
  const lastReplyId = messages?.findLast((m) => m.role === 'assistant')?.id;
  // The greeting alone isn't a reply to anything, so it gets no rating.
  const hasUserTurn = messages?.some((m) => m.role === 'user') ?? false;
  const { retry, rate, selectVersion, acknowledgeSafety, undoReport: undoReportAction } = actions;

  // ----- message actions (PRD F4) -----
  const [actionsFor, setActionsFor] = useState<ChatMessage | null>(null);
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    messageId: string;
    text: string;
  } | null>(null);
  const [undoable, setUndoable] = useState<ReadonlySet<string>>(new Set());
  const reportTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = reportTimers.current;
    return () => timers.forEach(clearTimeout); // leaving the screen: unsent reports stay hidden, not sent
  }, []);

  // Android back cancels an edit in progress before it leaves the chat.
  useBackHandler(editing !== null, () => setEditing(null));
  // The keyboard view measures itself against its parent, which sits below the header.
  const headerHeight = useHeaderHeight();
  // Keeps the newest message in view through the keyboard opening and replies streaming in.
  const { listRef, listProps, scrollToLatest } = useStickToBottom<FlashListRef<ChatMessage>>();
  // Switching to another chat opens it at its latest message.
  useEffect(() => {
    if (conversationId) scrollToLatest();
  }, [conversationId, scrollToLatest]);
  const closeActions = () => setActionsFor(null);
  const copy = (m: ChatMessage) => {
    closeActions();
    void Clipboard.setStringAsync(m.text);
    haptics.success();
  };
  const regenerate = (m: ChatMessage) => {
    closeActions();
    actions.regenerate(m.id);
  };
  const startEdit = (m: ChatMessage) => {
    closeActions();
    setEditing({ messageId: m.id, text: m.text });
  };
  const startReport = (m: ChatMessage) => {
    closeActions();
    setReportFor(m.id);
  };

  const submitReport = (reason: ReportReason, note: string) => {
    const messageId = reportFor;
    setReportFor(null);
    if (!messageId) return;
    haptics.warning();
    actions.hideReported(messageId);
    setUndoable((s) => new Set(s).add(messageId));
    reportTimers.current.set(
      messageId,
      setTimeout(() => {
        reportTimers.current.delete(messageId);
        setUndoable((s) => {
          const next = new Set(s);
          next.delete(messageId);
          return next;
        });
        void actions.submitReport(messageId, reason, note || undefined);
      }, REPORT_UNDO_MS),
    );
  };

  const undoReport = useCallback(
    (messageId: string) => {
      haptics.select();
      clearTimeout(reportTimers.current.get(messageId));
      reportTimers.current.delete(messageId);
      setUndoable((s) => {
        const next = new Set(s);
        next.delete(messageId);
        return next;
      });
      undoReportAction(messageId);
    },
    [undoReportAction],
  );

  const onRate = useCallback((id: string, value: Rating, reasons: RatingReason[]) => rate(id, value, reasons), [rate]);
  useEffect(() => {
    live.current = { send: actions.send, cancel: actions.cancel, stopSpeaking };
  });

  const startConversation = async () => {
    setEditing(null);
    stopSpeaking();
    if (!voiceEnabled) toggleVoice(); // replies are read aloud in conversation mode
    await loop.open();
    const { notice } = loop.getState();
    if (notice === 'no-permission') explainDenied('denied');
    else if (notice === 'unavailable') explainDenied('unavailable');
  };

  const onSend = (text: string) => {
    scrollToLatest();
    if (editing) {
      actions.edit(editing.messageId, text);
      setEditing(null);
    } else {
      actions.send(text);
    }
  };

  // ----- break reminder (PRD FR-1.6) -----
  const updatePreference = useUpdatePreference();
  const [dismissedRun, setDismissedRun] = useState<number | null>(null);
  const now = useMinuteClock();
  const breakRun = prefs.breakReminders ? breakReminderDue(conversation, now) : null;
  const showBreak = breakRun !== null && breakRun !== dismissedRun && !busy;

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
        onActions={setActionsFor}
        showFeedback={hasUserTurn && item.id === lastReplyId && item.id === lastId}
        onRate={onRate}
        onSelectVersion={selectVersion}
        onAcknowledgeSafety={acknowledgeSafety}
        canUndoReport={undoable.has(item.id)}
        onUndoReport={undoReport}
      />
    ),
    [
      accent,
      lastId,
      lastReplyId,
      hasUserTurn,
      retry,
      openedAt,
      speakingId,
      speakMessage,
      onRate,
      selectVersion,
      acknowledgeSafety,
      undoable,
      undoReport,
    ],
  );

  const onToggleVoice = () => {
    haptics.select();
    toggleVoice();
  };

  const openChats = () => {
    haptics.select();
    router.push({ pathname: '/chats', params: { characterId } });
  };

  if (!character) {
    return (
      <View style={styles.center}>
        {isPending ? <ActivityIndicator color={colors.text} /> : <Text style={styles.muted}>{t('chat.notFound')}</Text>}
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
                    {speaking
                      ? t('chat.statusSpeaking')
                      : busy
                        ? t('chat.statusTyping')
                        : voiceEnabled
                          ? t('chat.statusAiVoice')
                          : t('chat.statusAi')}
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
                  accessibilityLabel={t('chat.voiceMode')}
                  style={[
                    styles.chip,
                    voiceEnabled && {
                      backgroundColor: withAlpha(accent, 0.18),
                      borderColor: withAlpha(accent, 0.7),
                    },
                  ]}
                >
                  <VoiceWave color={voiceEnabled ? accent : colors.textFaint} active={speaking} />
                  {voiceEnabled ? null : <View style={styles.chipSlash} />}
                </Pressable>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/memory/[characterId]',
                      params: { characterId },
                    })
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('chat.whatRemembers', { name: character.name })}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>✦</Text>
                </Pressable>
                <Pressable
                  onPress={openChats}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('chats.withName', { name: character.name })}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>☰</Text>
                </Pressable>
              </View>
            ),
          }}
        />
        <ConnectionBanner />
        <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={headerHeight}>
          <FlashList
            ref={listRef}
            {...listProps}
            data={messages ?? []}
            renderItem={renderItem}
            keyExtractor={(m) => m.id}
            getItemType={(m) => m.role}
            ListHeaderComponent={<Hero character={character} busy={busy} speaking={speaking} />}
            ListFooterComponent={
              showBreak ? (
                <BreakReminder
                  onDismiss={() => setDismissedRun(breakRun)}
                  onLessOften={() => updatePreference('breakReminders', false)}
                />
              ) : null
            }
            maintainVisibleContentPosition={{ startRenderingFromBottom: true }}
            contentContainerStyle={styles.listContent}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
          <Composer
            accent={accent}
            busy={busy}
            onSend={onSend}
            onStop={actions.cancel}
            editing={editing}
            onCancelEdit={() => setEditing(null)}
            speech={speech}
            speechLang={speechLang}
            onConversation={() => void startConversation()}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Sheet visible={actionsFor !== null} onClose={closeActions}>
        {actionsFor ? (
          <>
            <SheetAction label={t('chat.copy')} onPress={() => copy(actionsFor)} />
            {actionsFor.role === 'user' && canEdit(conversation, actionsFor.id) ? (
              <SheetAction label={t('chat.edit')} onPress={() => startEdit(actionsFor)} />
            ) : null}
            {actionsFor.role === 'assistant' && canRegenerate(conversation, actionsFor.id) ? (
              <SheetAction label={t('chat.regenerate')} hint={t('chat.regenerateHint')} onPress={() => regenerate(actionsFor)} />
            ) : null}
            {actionsFor.role === 'assistant' && actionsFor.text ? (
              <SheetAction label={t('chat.report')} destructive onPress={() => startReport(actionsFor)} />
            ) : null}
          </>
        ) : null}
      </Sheet>
      <ConversationMode
        state={talk}
        name={character.name}
        emoji={character.avatarEmoji}
        accent={accent}
        replyText={lastMessage?.role === 'assistant' ? lastMessage.text : undefined}
        onTap={() => loop.tap()}
        onClose={() => loop.close()}
      />
      <ReportSheet visible={reportFor !== null} onClose={() => setReportFor(null)} onSubmit={submitReport} />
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
        {character.tags.map((tag) => (
          <Text
            key={tag}
            style={[
              styles.tag,
              {
                color: accent,
                borderColor: withAlpha(accent, 0.35),
                backgroundColor: withAlpha(accent, 0.1),
              },
            ]}
          >
            {tagLabel(character, tag)}
          </Text>
        ))}
      </View>
    </Entrance>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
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
  chipSlash: {
    position: 'absolute',
    width: 2,
    height: 22,
    borderRadius: 1,
    backgroundColor: colors.textMuted,
    transform: [{ rotate: '-45deg' }],
  },
  hero: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  heroName: { ...font.title, color: colors.text, marginTop: spacing.lg },
  heroTagline: { ...font.body, color: colors.textMuted, textAlign: 'center' },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  tag: {
    ...font.tiny,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    overflow: 'hidden',
  },
});
