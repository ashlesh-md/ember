import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CharacterCard } from '../components/CharacterCard';
import { ConnectionBanner } from '../components/ConnectionBanner';
import { useCharacters } from '../hooks/queries';
import { colors, font, radius, spacing } from '../theme/theme';

export function CharacterListScreen() {
  const router = useRouter();
  const { data: characters = [], isPending, isError, error, isRefetching, refetch } = useCharacters();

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
        ItemSeparatorComponent={Separator}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              Ember
            </Text>
            <Text style={styles.subtitle}>Pick someone to talk to. They reply in real time.</Text>
          </View>
        }
        ListEmptyComponent={
          isError ? (
            <View style={styles.empty}>
              <Text style={styles.errorText}>{error.message}</Text>
              <Pressable onPress={() => void refetch()} style={styles.retry} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : isPending ? (
            <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const Separator = () => <View style={{ height: spacing.md }} />;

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
