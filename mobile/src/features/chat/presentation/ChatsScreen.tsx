import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Character, useCharacters } from '@/features/characters';
import { speechLocale } from '@/shared/domain/language';
import { useLanguage, useT } from '@/shared/i18n';
import { Orb } from '@/shared/ui/components/Orb';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing } from '@/shared/ui/theme';

import { Conversation } from '../domain/Conversation';
import { conversationTitle } from '../domain/conversationList';
import { chatDate } from './chatDate';
import { Sheet, SheetAction } from './components/Sheet';
import { useConversationActions, useConversationList, useConversationSearch } from './hooks/chat';

interface Row {
  conversation: Conversation;
  character: Character | undefined;
  /** The last message, or the matching message while searching. */
  preview: string;
}

/** The newest message with text, as the list's preview line. */
function lastText(c: Conversation): string {
  return (
    c.messages
      .findLast((m) => m.text.trim() && !m.reported)
      ?.text.replace(/\s+/g, ' ')
      .trim() ?? ''
  );
}

/**
 * The chat list (PRD F7): every chat, or one character's, pinned first, with
 * on-device search, new chat, pin and delete.
 */
export function ChatsScreen({ characterId }: { characterId?: string }) {
  const t = useT();
  const locale = speechLocale(useLanguage());
  const { data: characters } = useCharacters();
  const byId = useMemo(() => new Map((characters ?? []).map((c) => [c.id, c])), [characters]);
  const character = characterId ? byId.get(characterId) : undefined;

  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const list = useConversationList(characterId);
  const hits = useConversationSearch(query);
  const { create, pin, remove } = useConversationActions();
  const [optionsFor, setOptionsFor] = useState<Row | null>(null);
  const [now] = useState(Date.now);

  const rows: Row[] = useMemo(() => {
    if (!searching) return list.map((c) => ({ conversation: c, character: byId.get(c.characterId), preview: lastText(c) }));
    const inScope = new Map(list.map((c) => [c.id, c]));
    return hits.flatMap((h) => {
      const c = inScope.get(h.conversationId);
      return c ? [{ conversation: c, character: byId.get(c.characterId), preview: h.snippet }] : [];
    });
  }, [searching, list, hits, byId]);

  const openChat = (c: Conversation) => {
    haptics.select();
    // Back to the chat screen if it is underneath (updating which chat it shows), else open it.
    router.dismissTo({ pathname: '/chat/[characterId]', params: { characterId: c.characterId, conversationId: c.id } });
  };

  const newChat = () => {
    if (!character) return;
    haptics.select();
    const conversationId = create(character);
    router.dismissTo({ pathname: '/chat/[characterId]', params: { characterId: character.id, conversationId } });
  };

  const togglePin = (row: Row) => {
    setOptionsFor(null);
    haptics.select();
    pin(row.conversation.id, !row.conversation.pinned);
  };

  const confirmDelete = (row: Row) => {
    setOptionsFor(null);
    haptics.warning();
    const name = row.character?.name ?? t('common.yourCharacter');
    const doDelete = () => remove(row.conversation.id);
    if (Platform.OS === 'web') return doDelete();
    Alert.alert(t('chats.deleteTitle'), t('chats.deleteBody', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('chats.deleteConfirm'), style: 'destructive', onPress: doDelete },
    ]);
  };

  const empty = searching
    ? t('chats.noResults', { query: query.trim() })
    : character
      ? t('chats.emptyWith', { name: character.name })
      : t('chats.empty');

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: character ? t('chats.withName', { name: character.name }) : t('chats.title'),
          headerRight: character
            ? () => (
                <Pressable onPress={newChat} hitSlop={8} accessibilityRole="button" style={styles.newChat}>
                  <Text style={styles.newChatText}>+ {t('chats.newChat')}</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <View style={styles.search}>
        <Text style={styles.searchIcon} accessibilityElementsHidden importantForAccessibility="no">
          ⌕
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('chats.searchChats')}
          placeholderTextColor={colors.textFaint}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          maxLength={80}
          accessibilityLabel={t('chats.searchChats')}
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('chats.clearSearch')}
          >
            <Text style={styles.clear}>✕</Text>
          </Pressable>
        ) : null}
      </View>
      {/* FlatList, not FlashList: a few dozen short rows, and FlashList misplaced rows when pinning reordered them. */}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.conversation.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
        renderItem={({ item }) => (
          <ChatRow
            row={item}
            showName={!characterId}
            date={chatDate(item.conversation.updatedAt, now, locale)}
            onPress={() => openChat(item.conversation)}
            onOptions={() => setOptionsFor(item)}
            onTogglePin={() => togglePin(item)}
            onDelete={() => confirmDelete(item)}
          />
        )}
      />
      <Sheet
        visible={optionsFor !== null}
        onClose={() => setOptionsFor(null)}
        title={optionsFor ? (conversationTitle(optionsFor.conversation) ?? t('chats.untitled')) : undefined}
      >
        {optionsFor ? (
          <>
            <SheetAction
              label={optionsFor.conversation.pinned ? t('chats.unpin') : t('chats.pin')}
              onPress={() => togglePin(optionsFor)}
            />
            <SheetAction label={t('chats.delete')} destructive onPress={() => confirmDelete(optionsFor)} />
          </>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

function ChatRow({
  row,
  showName,
  date,
  onPress,
  onOptions,
  onTogglePin,
  onDelete,
}: {
  row: Row;
  showName: boolean;
  date: string;
  onPress: () => void;
  onOptions: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { conversation: c, character } = row;
  const title = conversationTitle(c) ?? t('chats.untitled');
  const pinLabel = c.pinned ? t('chats.unpin') : t('chats.pin');
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPress}
        onLongPress={onOptions}
        accessibilityRole="button"
        accessibilityLabel={[title, showName ? character?.name : undefined, c.pinned ? t('chats.pinned') : undefined, date]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={row.preview}
        // Screen readers get pin and delete as actions on the row itself.
        accessibilityActions={[
          { name: 'pin', label: pinLabel },
          { name: 'delete', label: t('chats.delete') },
        ]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'pin' ? onTogglePin() : onDelete())}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
      >
        <Orb emoji={character?.avatarEmoji ?? '💬'} color={character?.accentColor ?? colors.primary} size={44} orbit={false} />
        <View style={styles.rowText}>
          <View style={styles.rowTop}>
            <Text style={styles.title} numberOfLines={1}>
              {c.pinned ? '📌 ' : ''}
              {title}
            </Text>
            <Text style={styles.date}>{date}</Text>
          </View>
          {showName && character ? <Text style={styles.name}>{character.name}</Text> : null}
          <Text style={styles.preview} numberOfLines={2}>
            {row.preview}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onOptions}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t('chats.options', { title })}
        style={styles.more}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <Text style={styles.moreText}>⋯</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  newChat: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  newChatText: { ...font.caption, fontWeight: '700', color: colors.bg },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchIcon: { fontSize: 18, color: colors.textFaint },
  searchInput: { flex: 1, ...font.body, color: colors.text, paddingVertical: spacing.sm + 2 },
  clear: { fontSize: 14, color: colors.textMuted },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  empty: { ...font.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: { ...font.heading, color: colors.text, flex: 1 },
  date: { ...font.caption, color: colors.textFaint },
  name: { ...font.caption, color: colors.textMuted, fontWeight: '600' },
  preview: { ...font.caption, color: colors.textMuted },
  more: { paddingHorizontal: spacing.sm, paddingVertical: spacing.md },
  moreText: { fontSize: 20, color: colors.textMuted },
});
