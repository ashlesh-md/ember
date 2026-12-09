import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useChatStore } from '@/features/chat/chatStore';
import { Avatar } from '@/ui/Avatar';
import { colors, font, radius, spacing, withAlpha } from '@/ui/theme';

import { Character } from '../charactersStore';

interface Props {
  character: Character;
  onPress: (id: string) => void;
}

export const CharacterCard = memo(function CharacterCard({ character, onPress }: Props) {
  // Subscribe to just this card's preview string, not the whole store.
  const preview = useChatStore((s) => {
    const msgs = s.conversations[character.id]?.messages;
    const last = msgs?.[msgs.length - 1];
    return msgs && msgs.length > 1 && last ? `${last.role === 'user' ? 'You: ' : ''}${last.text}` : undefined;
  });

  return (
    <Pressable
      onPress={() => onPress(character.id)}
      accessibilityRole="button"
      accessibilityLabel={`Chat with ${character.name}. ${character.tagline}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.glow, { backgroundColor: withAlpha(character.accent_color, 0.12) }]} />
      <Avatar emoji={character.avatar_emoji} color={character.accent_color} size={56} />
      <View style={styles.body}>
        <Text style={styles.name}>{character.name}</Text>
        <Text style={styles.tagline} numberOfLines={2}>
          {preview ?? character.tagline}
        </Text>
        <View style={styles.tags}>
          {character.tags.map((t) => (
            <Text key={t} style={[styles.tag, { color: character.accent_color, borderColor: withAlpha(character.accent_color, 0.4) }]}>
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
