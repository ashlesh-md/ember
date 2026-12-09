import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Character } from '@/domain/entities/Character';

import { useLastMessagePreview } from '../hooks/chat';
import { Entrance } from '../motion/Entrance';
import { Tilt3D, useTiltLayer } from '../motion/Tilt3D';
import { colors, depth, font, radius, spacing, withAlpha } from '../theme/theme';
import { Orb } from './Orb';

interface Props {
  character: Character;
  index: number;
  onPress: (id: string) => void;
}

export const CharacterCard = memo(function CharacterCard({ character, index, onPress }: Props) {
  // Subscribes to just this card's preview string, not the whole store.
  const preview = useLastMessagePreview(character.id);
  const accent = character.accentColor;

  return (
    // Cards swing up into place one after another, like dealt from a deck.
    <Entrance variant="deal" delay={120 + index * 90}>
      <Tilt3D
        onPress={() => onPress(character.id)}
        borderRadius={radius.xl}
        accessibilityLabel={`Chat with ${character.name}. ${character.tagline}`}
        accessibilityHint={preview ? `Last message: ${preview}` : undefined}
        style={[styles.card, { boxShadow: `${depth.card}, ${depth.glow(accent, 40, 0.18)}` }]}
      >
        <LinearGradient
          colors={[withAlpha(accent, 0.22), withAlpha(colors.surface, 0.92), withAlpha(colors.bgElevated, 0.96)]}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius.xl }]}
        />
        {/* Top-edge highlight: light catching the rim of a glass card. */}
        <View style={[styles.rim, { borderColor: withAlpha(accent, 0.35) }]} />

        <Layer depth={14}>
          <Orb emoji={character.avatarEmoji} color={accent} size={58} />
        </Layer>
        <Layer depth={6} style={styles.body}>
          <Text style={styles.name}>{character.name}</Text>
          <Text style={styles.tagline} numberOfLines={2}>
            {preview ?? character.tagline}
          </Text>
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
        </Layer>
        <Layer depth={10}>
          <Text style={[styles.chevron, { color: withAlpha(accent, 0.8) }]}>›</Text>
        </Layer>
      </Tilt3D>
    </Entrance>
  );
});

function Layer({ depth: d, style, children }: { depth: number; style?: object; children: React.ReactNode }) {
  const parallax = useTiltLayer(d);
  return <Animated.View style={[style, parallax]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.lg + 2,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
  },
  rim: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderBottomColor: 'transparent',
    borderRightColor: 'transparent',
  },
  body: { flex: 1, gap: spacing.xs },
  name: { ...font.heading, fontSize: 19, color: colors.text },
  tagline: { ...font.caption, color: colors.textMuted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  tag: {
    ...font.tiny,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  chevron: { fontSize: 28, fontWeight: '300', marginRight: spacing.xs },
});
