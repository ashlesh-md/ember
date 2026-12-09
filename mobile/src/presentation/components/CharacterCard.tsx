import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Character } from '@/domain/entities/Character';

import { useLastMessagePreview } from '../hooks/chat';
import { colors, font, radius, spacing, withAlpha } from '../theme/theme';
import { Avatar } from './Avatar';

interface Props {
  character: Character;
  onPress: (id: string) => void;
}

export const CharacterCard = memo(function CharacterCard({ character, onPress }: Props) {
  // Subscribes to just this card's preview string, not the whole store.
  const preview = useLastMessagePreview(character.id);

  return (
    <Pressable
      onPress={() => onPress(character.id)}
      accessibilityRole="button"
      accessibilityLabel={`Chat with ${character.name}. ${character.tagline}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.glow, { backgroundColor: withAlpha(character.accentColor, 0.12) }]} />
      <Avatar emoji={character.avatarEmoji} color={character.accentColor} size={56} />
      <View style={styles.body}>
        <Text style={styles.name}>{character.name}</Text>
        <Text style={styles.tagline} numberOfLines={2}>
          {preview ?? character.tagline}
        </Text>
        <View style={styles.tags}>
          {character.tags.map((t) => (
            <Text key={t} style={[styles.tag, { color: character.accentColor, borderColor: withAlpha(character.accentColor, 0.4) }]}>
              {t}
            </Text>
          ))}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  pressed: { transform: [{ scale: 0.985 }], opacity: 0.9 },
  glow: { position: 'absolute', top: -40, left: -40, width: 140, height: 140, borderRadius: 70 },
  body: { flex: 1, gap: spacing.xs },
  name: { ...font.heading, color: colors.text },
  tagline: { ...font.caption, color: colors.textMuted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  tag: { ...font.tiny, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
});
