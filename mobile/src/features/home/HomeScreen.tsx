import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Character,
  CharacterCard,
  DiscoveryFilter,
  homeSections,
  isFiltering,
  searchCharacters,
  tagLabelsOf,
  tagsByPopularity,
  useCharacters,
} from '@/features/characters';
import { ConnectionBanner, LiveIndicator, useLastMessagePreview, useRecentChats } from '@/features/chat';
import { errorText, Translate, useT } from '@/shared/i18n';
import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, readableOn, spacing } from '@/shared/ui/theme';

type Row =
  | { kind: 'section'; key: string; title: string }
  | { kind: 'card'; key: string; character: Character; index: number }
  | { kind: 'empty'; key: string; text: string };

const AnimatedFlatList = Animated.FlatList<Row>;

/** Flatten the catalog into list rows: filtered results, or the home sections (PRD FR-9.2). */
function buildRows(
  characters: readonly Character[],
  filter: DiscoveryFilter,
  recent: ReturnType<typeof useRecentChats>,
  now: number,
  t: Translate,
): Row[] {
  const cards = (list: readonly Character[], prefix: string, from: number): Row[] =>
    list.map((character, i) => ({
      kind: 'card',
      key: `${prefix}:${character.id}`,
      character,
      index: from + i,
    }));

  if (isFiltering(filter)) {
    const found = searchCharacters(characters, filter);
    if (found.length === 0) {
      const query = filter.text.trim();
      return [
        {
          kind: 'empty',
          key: 'empty',
          text: query
            ? t('home.noMatchSearch', { query })
            : t('home.noMatchTag', { tag: filter.tag ? (tagLabelsOf(characters)[filter.tag] ?? filter.tag) : '' }),
        },
      ];
    }
    return [
      {
        kind: 'section',
        key: 's:results',
        title: t('home.results', { count: found.length }),
      },
      ...cards(found, 'r', 0),
    ];
  }

  const { continueChatting, newest, others } = homeSections(characters, recent, now);
  const rows: Row[] = [];
  let index = 0;
  const add = (title: string, list: readonly Character[], prefix: string) => {
    if (list.length === 0) return;
    rows.push({ kind: 'section', key: `s:${prefix}`, title }, ...cards(list, prefix, index));
    index += list.length;
  };
  add(t('home.continueChatting'), continueChatting, 'continue');
  add(t('home.new'), newest, 'new');
  add(continueChatting.length || newest.length ? t('home.moreCharacters') : t('home.characters'), others, 'all');
  return rows;
}

/**
 * Home: the character catalog plus live chat state (last-message previews,
 * connection status). It composes the characters and chat features, which
 * don't know about each other.
 */
export function HomeScreen() {
  const router = useRouter();
  const { data: characters = [], isPending, isError, error, isRefetching, refetch } = useCharacters();
  const recent = useRecentChats();
  const t = useT();
  const [filter, setFilter] = useState<DiscoveryFilter>({
    text: '',
    tag: null,
  });
  // "New" is judged against when the screen opened; it doesn't need to tick.
  const [now] = useState(() => Date.now());
  const scrollY = useSharedValue(0);

  const tags = useMemo(() => tagsByPopularity(characters), [characters]);
  const tagLabels = useMemo(() => tagLabelsOf(characters), [characters]);
  const rows = useMemo(() => buildRows(characters, filter, recent, now, t), [characters, filter, recent, now, t]);

  const openChat = useCallback(
    (id: string) => {
      Keyboard.dismiss();
      router.push({
        pathname: '/chat/[characterId]',
        params: { characterId: id },
      });
    },
    [router],
  );

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // The big title recedes into the distance as you scroll up. Pulling down (to refresh) leaves it
  // alone, so it stays with the content instead of sliding over the search field.
  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 90], [1, 0], Extrapolation.CLAMP),
    transform: [
      { perspective: 800 },
      {
        translateY: interpolate(scrollY.value, [0, 120], [0, -30], Extrapolation.CLAMP),
      },
      {
        rotateX: `${interpolate(scrollY.value, [0, 120], [0, 35], Extrapolation.CLAMP)}deg`,
      },
      {
        scale: interpolate(scrollY.value, [0, 120], [1, 0.9], Extrapolation.CLAMP),
      },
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
      {/* Tapping anywhere outside the search field puts the keyboard away. */}
      <Pressable style={styles.flex} onPress={Keyboard.dismiss} accessible={false}>
        <SafeAreaView style={styles.flex} edges={['top']}>
          <ConnectionBanner />
          <AnimatedFlatList
            data={characters.length ? rows : []}
            keyExtractor={(row) => row.key}
            renderItem={({ item }) =>
              item.kind === 'card' ? (
                <CharacterRow character={item.character} index={item.index} onPress={openChat} />
              ) : item.kind === 'section' ? (
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  {item.title}
                </Text>
              ) : (
                <Text style={styles.noMatch} accessibilityLiveRegion="polite">
                  {item.text}
                </Text>
              )
            }
            contentContainerStyle={styles.list}
            ItemSeparatorComponent={Separator}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refresh} tintColor={colors.text} />}
            ListHeaderComponent={
              <View>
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
                          router.push('/chats');
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.chats')}
                        style={styles.settings}
                      >
                        <Text style={styles.settingsIcon}>☰</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          haptics.select();
                          router.push('/settings');
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.settings')}
                        style={styles.settings}
                      >
                        <Text style={styles.settingsIcon}>⚙︎</Text>
                      </Pressable>
                    </View>
                  </View>
                  <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
                </Animated.View>
                {characters.length > 0 ? <Discovery tags={tags} labels={tagLabels} filter={filter} onChange={setFilter} /> : null}
              </View>
            }
            ListEmptyComponent={
              isError ? (
                <View style={styles.empty}>
                  <Text style={styles.errorText}>{errorText(error)}</Text>
                  <Pressable onPress={refresh} style={styles.retry} accessibilityRole="button">
                    <Text style={styles.retryText}>{t('common.tryAgain')}</Text>
                  </Pressable>
                </View>
              ) : isPending ? (
                <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.text} />
              ) : undefined
            }
          />
        </SafeAreaView>
      </Pressable>
    </View>
  );
}

/** Search box and tag chips. The chips scroll sideways; the selected one is filled. */
function Discovery({
  tags,
  labels,
  filter,
  onChange,
}: {
  tags: readonly string[];
  labels: Readonly<Record<string, string>>;
  filter: DiscoveryFilter;
  onChange: (filter: DiscoveryFilter) => void;
}) {
  const t = useT();
  const pick = (tag: string | null) => {
    haptics.select();
    Keyboard.dismiss();
    onChange({ ...filter, tag: filter.tag === tag ? null : tag });
  };
  return (
    <View style={styles.discovery}>
      <View style={styles.search}>
        <Text style={styles.searchIcon} accessibilityElementsHidden importantForAccessibility="no">
          ⌕
        </Text>
        <TextInput
          value={filter.text}
          onChangeText={(text) => onChange({ ...filter, text })}
          placeholder={t('home.search')}
          placeholderTextColor={colors.textFaint}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          maxLength={60}
          accessibilityLabel={t('home.search')}
        />
        {filter.text ? (
          <Pressable
            onPress={() => onChange({ ...filter, text: '' })}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('home.clearSearch')}
          >
            <Text style={styles.clear}>✕</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        <Chip label={t('home.all')} a11y={t('home.allCharacters')} selected={filter.tag === null} onPress={() => pick(null)} />
        {tags.map((tag) => (
          <Chip
            key={tag}
            label={`#${labels[tag] ?? tag}`}
            a11y={t('home.filterBy', { tag: labels[tag] ?? tag })}
            selected={filter.tag === tag}
            onPress={() => pick(tag)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function Chip({ label, a11y, selected, onPress }: { label: string; a11y: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={a11y}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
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
  discovery: { gap: spacing.md, marginBottom: spacing.lg },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  searchIcon: { fontSize: 18, color: colors.textFaint },
  searchInput: {
    flex: 1,
    ...font.body,
    color: colors.text,
    paddingVertical: spacing.md,
  },
  clear: { fontSize: 14, color: colors.textFaint, padding: spacing.xs },
  chips: { gap: spacing.sm, paddingRight: spacing.lg },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...font.caption, color: colors.textMuted, fontWeight: '600' },
  chipTextSelected: { color: colors.bg },
  sectionTitle: {
    ...font.tiny,
    color: colors.textFaint,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  noMatch: {
    ...font.body,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  errorText: { ...font.caption, color: colors.textMuted, textAlign: 'center' },
  retry: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  retryText: { color: readableOn(colors.primary), fontWeight: '700' },
});
