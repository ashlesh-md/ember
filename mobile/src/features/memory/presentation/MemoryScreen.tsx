import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useCharacter } from '@/features/characters';
import { AppError } from '@/shared/domain/errors';
import { errorText, useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { useBackHandler } from '@/shared/ui/useBackHandler';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { checkMemoryText, MAX_MEMORY_CHARS } from '../domain/Memory';
import { useCharacterMemory, useMemoryAction } from './queries';

/** "What <Character> remembers": see, edit, delete, add, or turn memory off (PRD FR-6.3, UX spec). */
export function MemoryScreen({ characterId }: { characterId: string }) {
  const t = useT();
  const headerHeight = useHeaderHeight();
  const { data: character } = useCharacter(characterId);
  const { data, isPending, isError, refetch, isRefetching } = useCharacterMemory(characterId);
  const action = useMemoryAction(characterId);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  const name = character?.name ?? t('common.yourCharacter');
  const accent = character?.accentColor ?? colors.primary;
  // Validation stops bad input before it is sent, so a failure here is the network or the server.
  const failed = action.error ? (action.error instanceof AppError ? errorText(action.error) : t('memory.saveFailed')) : null;

  useBackHandler(editing !== null, () => setEditing(null));

  const add = () => {
    if (checkMemoryText(draft)) return;
    haptics.select();
    action.mutate({ kind: 'add', text: draft }, { onSuccess: () => setDraft('') });
  };

  const saveEdit = () => {
    if (!editing || checkMemoryText(editing.text)) return;
    action.mutate({ kind: 'edit', id: editing.id, text: editing.text });
    setEditing(null);
  };

  const confirmForget = () =>
    Alert.alert(t('memory.forgetTitle'), t('memory.forgetBody', { name, count: data?.memories.length ?? 0 }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('memory.forgetAll'), style: 'destructive', onPress: () => action.mutate({ kind: 'forgetAll' }) },
    ]);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <Stack.Screen options={{ title: t('nav.memory') }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {t('chat.whatRemembers', { name })}
          </Text>
          <Text style={styles.body}>{t('memory.intro', { name })}</Text>
        </View>

        {isPending ? (
          <ActivityIndicator color={accent} style={styles.loading} />
        ) : isError || !data ? (
          <View style={styles.card}>
            <Text style={styles.body}>{t('memory.loadFailed')}</Text>
            <Pressable onPress={() => void refetch()} accessibilityRole="button" disabled={isRefetching}>
              <Text style={[styles.link, { color: accent }]}>{isRefetching ? t('common.trying') : t('common.retry')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <Text style={styles.toggleTitle}>{t('memory.toggle')}</Text>
                <Text style={styles.caption}>{data.enabled ? t('memory.on', { name }) : t('memory.off', { name })}</Text>
              </View>
              <Switch
                value={data.enabled}
                onValueChange={(value) => {
                  haptics.select();
                  action.mutate({ kind: 'enabled', value });
                }}
                trackColor={{ true: accent, false: colors.border }}
                accessibilityLabel={t('memory.toggle')}
              />
            </View>

            <View style={styles.addRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t('memory.addPlaceholder', { name })}
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                maxLength={MAX_MEMORY_CHARS}
                returnKeyType="done"
                onSubmitEditing={add}
                accessibilityLabel={t('memory.addPlaceholder', { name })}
              />
              <Pressable
                onPress={add}
                disabled={!!checkMemoryText(draft) || action.isPending}
                accessibilityRole="button"
                accessibilityLabel={t('memory.addLabel')}
                style={[styles.addButton, { backgroundColor: accent }, !!checkMemoryText(draft) && styles.disabled]}
              >
                <Text style={styles.addText}>{t('memory.add')}</Text>
              </Pressable>
            </View>

            {failed ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {failed}
              </Text>
            ) : null}

            {data.memories.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.body}>{t('memory.nothingYet', { name })}</Text>
              </View>
            ) : (
              <View style={[styles.list, !data.enabled && styles.dimmed]}>
                {data.memories.map((m) =>
                  editing?.id === m.id ? (
                    <View key={m.id} style={[styles.card, { borderColor: withAlpha(accent, 0.6) }]}>
                      <TextInput
                        value={editing.text}
                        onChangeText={(text) => setEditing({ id: m.id, text })}
                        style={styles.editInput}
                        multiline
                        autoFocus
                        maxLength={MAX_MEMORY_CHARS}
                        accessibilityLabel={t('memory.editLabel')}
                      />
                      <View style={styles.actions}>
                        <Pressable onPress={() => setEditing(null)} accessibilityRole="button" hitSlop={8}>
                          <Text style={styles.secondary}>{t('common.cancel')}</Text>
                        </Pressable>
                        <Pressable
                          onPress={saveEdit}
                          accessibilityRole="button"
                          hitSlop={8}
                          disabled={!!checkMemoryText(editing.text)}
                        >
                          <Text style={[styles.link, { color: accent }]}>{t('common.save')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View key={m.id} style={styles.card}>
                      <Pressable
                        onPress={() => setEditing({ id: m.id, text: m.text })}
                        accessibilityRole="button"
                        accessibilityHint={t('memory.editHint')}
                        style={styles.flex}
                      >
                        <Text style={styles.memoryText}>{m.text}</Text>
                        <Text style={styles.caption}>
                          {t(`memory.categories.${m.category}`)} ·{' '}
                          {m.source === 'user' ? t('memory.youAdded') : t('memory.fromChat')}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.select();
                          action.mutate({ kind: 'remove', id: m.id });
                        }}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={t('memory.deleteLabel', { text: m.text })}
                        style={styles.delete}
                      >
                        <Text style={styles.deleteText}>✕</Text>
                      </Pressable>
                    </View>
                  ),
                )}
              </View>
            )}

            {data.memories.length > 0 ? (
              <Pressable onPress={confirmForget} accessibilityRole="button" style={styles.forget}>
                <Text style={styles.forgetText}>{t('memory.forgetAll')}</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.lg, paddingBottom: spacing.xxl * 2 },
  header: { gap: spacing.sm },
  title: { ...font.title, color: colors.text },
  body: { ...font.body, color: colors.textMuted },
  caption: { ...font.caption, color: colors.textFaint },
  link: { ...font.body, fontWeight: '600' },
  secondary: { ...font.body, color: colors.textMuted },
  loading: { marginTop: spacing.xxl },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggleTitle: { ...font.heading, color: colors.text },
  addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  input: {
    flex: 1,
    ...font.body,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  addButton: { borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  addText: { ...font.heading, color: colors.bg },
  disabled: { opacity: 0.35 },
  error: { ...font.caption, color: colors.danger },
  list: { gap: spacing.sm },
  dimmed: { opacity: 0.45 },
  card: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  memoryText: { ...font.body, color: colors.text, marginBottom: 2 },
  editInput: { ...font.body, color: colors.text, width: '100%', minHeight: 44 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xl, width: '100%' },
  delete: { padding: spacing.xs },
  deleteText: { fontSize: 16, color: colors.textFaint },
  forget: { alignSelf: 'center', paddingVertical: spacing.md },
  forgetText: { ...font.body, color: colors.danger, fontWeight: '600' },
});
