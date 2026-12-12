import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Character, CharacterCard, useCharacters } from '@/features/characters';
import { ConnectionBanner, LiveIndicator, useLastMessagePreview } from '@/features/chat';
import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, readableOn, spacing } from '@/shared/ui/theme';

const AnimatedFlatList = Animated.FlatList<Character>;

/**
 * Home: the character catalog plus live chat state (last-message previews,
 * connection status). It composes the characters and chat features, which
 * don't know about each other.
 */
export function HomeScreen() {
  const router = useRouter();
  const { data: characters = [], isPending, isError, error, isRefetching, refetch } = useCharacters();
  const scrollY = useSharedValue(0);

  const openChat = useCallback(
    (id: string) => router.push({ pathname: '/chat/[characterId]', params: { characterId: id } }),
    [router],
  );

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // The big title recedes into the distance as you scroll, instead of just sliding away.
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 90], [1, 0], Extrapolation.CLAMP),
    transform: [
      { perspective: 800 },
      { translateY: interpolate(scrollY.value, [-100, 0, 120], [30, 0, -30], Extrapolation.CLAMP) },
      { rotateX: `${interpolate(scrollY.value, [0, 120], [0, 35], Extrapolation.CLAMP)}deg` },
      { scale: interpolate(scrollY.value, [-100, 0, 120], [1.08, 1, 0.9], Extrapolation.CLAMP) },
    ],
  }));

  const tints = useMemo(() => characters.slice(0, 3).map((c) => c.accentColor), [characters]);

  const refresh = () => {
    haptics.select();
    void refetch();
  };

  return (
    <View style={styles.screen}>
      <AuroraBackground tints={tints.length ? tints : [colors.primary]} />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <ConnectionBanner />
        <AnimatedFlatList
          data={characters}
          keyExtractor={(c) => c.id}
          renderItem={({ item, index }) => <CharacterRow character={item} index={index} onPress={openChat} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refresh} tintColor={colors.text} />}
          ListHeaderComponent={
            <Animated.View style={[styles.header, titleStyle]}>
              <View style={styles.titleRow}>
                <Text style={styles.title} accessibilityRole="header">
                  Ember
                </Text>
                <View style={styles.headerActions}>
                  <LiveIndicator />
                  <Pressable
                    onPress={() => {
                      haptics.select();
                      router.push('/settings');
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Settings"
                    style={styles.settings}
                  >
                    <Text style={styles.settingsIcon}>⚙︎</Text>
                  </Pressable>
                </View>
              </View>
              <Text style={styles.subtitle}>Characters that talk back, in real time.</Text>
            </Animated.View>
          }
          ListEmptyComponent={
            isError ? (
              <View style={styles.empty}>
                <Text style={styles.errorText}>{error.message}</Text>
                <Pressable onPress={refresh} style={styles.retry} accessibilityRole="button">
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </View>
            ) : isPending ? (
              <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.text} />
            ) : undefined
          }
        />
      </SafeAreaView>
    </View>
  );
}

/** Subscribes to just this row's preview string, so one chat updating doesn't re-render every card. */
function CharacterRow(props: { character: Character; index: number; onPress: (id: string) => void }) {
  const preview = useLastMessagePreview(props.character.id);
  return <CharacterCard {...props} preview={preview} />;
}

const Separator = () => <View style={{ height: spacing.lg }} />;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  header: { marginBottom: spacing.xl, marginTop: spacing.lg, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  settings: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  settingsIcon: { fontSize: 18, color: colors.text },
  // No text shadow: inside the 3D-transformed header, iOS draws it as a visible box behind the text.
  title: { ...font.display, color: colors.text },
  subtitle: { ...font.body, color: colors.textMuted },
  empty: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl },
  errorText: { ...font.caption, color: colors.textMuted, textAlign: 'center' },
  retry: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  retryText: { color: readableOn(colors.primary), fontWeight: '700' },
});
