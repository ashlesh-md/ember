import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCharactersStore } from '@/features/characters/charactersStore';
import { CharacterCard } from '@/features/characters/components/CharacterCard';
import { ConnectionBanner } from '@/ui/ConnectionBanner';
import { colors, font, radius, spacing } from '@/ui/theme';

export default function HomeScreen() {
  const router = useRouter();
  const { characters, status, error, load } = useCharactersStore();

  useEffect(() => {
    void load();
  }, [load]);

  const openChat = useCallback(
    (id: string) => router.push({ pathname: '/chat/[characterId]', params: { characterId: id } }),
    [router],
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ConnectionBanner />
      <FlatList
        data={characters}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <CharacterCard character={item} onPress={openChat} />}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        refreshControl={
          <RefreshControl refreshing={status === 'loading' && characters.length > 0} onRefresh={load} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Ember</Text>
            <Text style={styles.subtitle}>Pick someone to talk to. They reply in real time.</Text>
          </View>
        }
        ListEmptyComponent={
          status === 'error' ? (
            <View style={styles.empty}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={load} style={styles.retry} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: { marginBottom: spacing.xl, marginTop: spacing.sm, gap: spacing.xs },
  title: { ...font.title, color: colors.text },
  subtitle: { ...font.caption, color: colors.textMuted },
  empty: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl },
  errorText: { ...font.caption, color: colors.textMuted, textAlign: 'center' },
  retry: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  retryText: { color: '#fff', fontWeight: '700' },
});
