import { Stack } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { checkMemoryText, MAX_MEMORY_CHARS, Memory } from '../domain/Memory';
import { useCharacterMemory, useMemoryAction } from './queries';

const CATEGORY_LABELS: Record<Memory['category'], string> = {
  identity: 'About you',
  preference: 'Likes',
  event: 'Plans',
  relationship: 'People',
  other: 'Note',
  health: 'Health',
  sexuality: 'Personal',
  religion: 'Beliefs',
  finances: 'Money',
  location: 'Place',
};

/** "What <Character> remembers": see, edit, delete, add, or turn memory off (PRD FR-6.3, UX spec). */
export function MemoryScreen({ characterId }: { characterId: string }) {
  const { data: character } = useCharacter(characterId);
  const { data, isPending, isError, refetch, isRefetching } = useCharacterMemory(characterId);
  const action = useMemoryAction(characterId);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  const name = character?.name ?? 'Your character';
  const accent = character?.accentColor ?? colors.primary;
  const failed = action.error instanceof AppError ? action.error.message : action.error ? 'That didn’t save. Try again.' : null;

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
    Alert.alert(`Forget everything?`, `${name} will forget all ${data?.memories.length ?? 0} things on this list. This can’t be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Forget everything', style: 'destructive', onPress: () => action.mutate({ kind: 'forgetAll' }) },
    ]);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: 'Memory' }} />
      <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            What {name} remembers
          </Text>
          <Text style={styles.body}>
            {name} uses these to pick up where you left off. Only {name} sees them. Health, money, beliefs and your address
            are never saved from chat; you can add them here yourself.
          </Text>
        </View>

        {isPending ? (
          <ActivityIndicator color={accent} style={styles.loading} />
        ) : isError || !data ? (
          <View style={styles.card}>
            <Text style={styles.body}>Couldn’t load memories. Check your connection.</Text>
            <Pressable onPress={() => void refetch()} accessibilityRole="button" disabled={isRefetching}>
              <Text style={[styles.link, { color: accent }]}>{isRefetching ? 'Trying…' : 'Retry'}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.toggleRow}>
              <View style={styles.flex}>
                <Text style={styles.toggleTitle}>Remember things about me</Text>
                <Text style={styles.caption}>
                  {data.enabled ? `${name} learns from your chats.` : `${name} won’t learn or use these until you turn this on.`}
                </Text>
              </View>
              <Switch
                value={data.enabled}
                onValueChange={(value) => {
                  haptics.select();
                  action.mutate({ kind: 'enabled', value });
                }}
                trackColor={{ true: accent, false: colors.border }}
                accessibilityLabel="Remember things about me"
              />
            </View>

            <View style={styles.addRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={`Add something for ${name} to remember`}
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                maxLength={MAX_MEMORY_CHARS}
                returnKeyType="done"
                onSubmitEditing={add}
                accessibilityLabel={`Add something for ${name} to remember`}
              />
              <Pressable
                onPress={add}
                disabled={!!checkMemoryText(draft) || action.isPending}
                accessibilityRole="button"
                accessibilityLabel="Add memory"
                style={[styles.addButton, { backgroundColor: accent }, !!checkMemoryText(draft) && styles.disabled]}
              >
                <Text style={styles.addText}>Add</Text>
              </Pressable>
            </View>

            {failed ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {failed}
              </Text>
            ) : null}

            {data.memories.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.body}>
                  Nothing yet. As you chat, {name} will remember things like your name and your plans. You can edit or delete
                  them here at any time.
                </Text>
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
                        accessibilityLabel="Edit memory"
                      />
                      <View style={styles.actions}>
                        <Pressable onPress={() => setEditing(null)} accessibilityRole="button" hitSlop={8}>
                          <Text style={styles.secondary}>Cancel</Text>
                        </Pressable>
                        <Pressable onPress={saveEdit} accessibilityRole="button" hitSlop={8} disabled={!!checkMemoryText(editing.text)}>
                          <Text style={[styles.link, { color: accent }]}>Save</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View key={m.id} style={styles.card}>
                      <Pressable
                        onPress={() => setEditing({ id: m.id, text: m.text })}
                        accessibilityRole="button"
                        accessibilityHint="Edit this memory"
                        style={styles.flex}
                      >
                        <Text style={styles.memoryText}>{m.text}</Text>
                        <Text style={styles.caption}>
                          {CATEGORY_LABELS[m.category]} · {m.source === 'user' ? 'You added' : 'From chat'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.select();
                          action.mutate({ kind: 'remove', id: m.id });
                        }}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete: ${m.text}`}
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
                <Text style={styles.forgetText}>Forget everything</Text>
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
