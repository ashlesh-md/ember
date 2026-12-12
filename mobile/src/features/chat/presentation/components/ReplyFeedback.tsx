import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { Rating } from '../../domain/Conversation';
import { RatingReason } from '../../domain/ports';

const DOWN_REASONS: { value: RatingReason; label: string }[] = [
  { value: 'out_of_character', label: 'Out of character' },
  { value: 'too_long', label: 'Too long' },
  { value: 'didnt_understand', label: "Didn't understand me" },
  { value: 'inappropriate', label: 'Inappropriate' },
  { value: 'other', label: 'Other' },
];

/** PRD FR-4.4: small, secondary thumbs under the latest reply; reasons are optional. */
export function RatingButtons({
  rating,
  accent,
  onRate,
}: {
  rating?: Rating;
  accent: string;
  onRate: (value: Rating, reasons: RatingReason[]) => void;
}) {
  const [askReason, setAskReason] = useState(false);
  const [sent, setSent] = useState(false);

  const rate = (value: Rating) => {
    haptics.select();
    onRate(value, []);
    setSent(false);
    setAskReason(value === -1);
  };

  return (
    <View>
      <View style={styles.row}>
        <Thumb label="👍" a11y="Good reply" active={rating === 1} accent={accent} onPress={() => rate(1)} />
        <Thumb label="👎" a11y="Bad reply" active={rating === -1} accent={accent} onPress={() => rate(-1)} />
      </View>
      {askReason && rating === -1 && !sent ? (
        <View style={styles.reasons}>
          {DOWN_REASONS.map((r) => (
            <Pressable
              key={r.value}
              onPress={() => {
                haptics.select();
                onRate(-1, [r.value]);
                setSent(true);
              }}
              accessibilityRole="button"
              style={styles.reason}
            >
              <Text style={styles.reasonText}>{r.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {sent ? <Text style={styles.thanks}>Thanks, that helps.</Text> : null}
    </View>
  );
}

function Thumb({ label, a11y, active, accent, onPress }: { label: string; a11y: string; active: boolean; accent: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: active }}
      style={[styles.thumb, active && { borderColor: withAlpha(accent, 0.6), backgroundColor: withAlpha(accent, 0.14) }]}
    >
      <Text style={[styles.thumbText, !active && styles.thumbIdle]}>{label}</Text>
    </Pressable>
  );
}

/** PRD FR-4.2: ‹ 2 / 3 › under a regenerated reply. Adjustable for screen readers. */
export function VersionSwitcher({ index, count, onSelect }: { index: number; count: number; onSelect: (i: number) => void }) {
  const go = (i: number) => {
    if (i < 0 || i >= count) return;
    haptics.select();
    onSelect(i);
  };
  return (
    <View
      style={styles.versions}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Version ${index + 1} of ${count}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => go(e.nativeEvent.actionName === 'increment' ? index + 1 : index - 1)}
    >
      <Pressable onPress={() => go(index - 1)} hitSlop={10} disabled={index === 0}>
        <Text style={[styles.arrow, index === 0 && styles.arrowOff]}>‹</Text>
      </Pressable>
      <Text style={styles.count}>
        {index + 1} / {count}
      </Text>
      <Pressable onPress={() => go(index + 1)} hitSlop={10} disabled={index === count - 1}>
        <Text style={[styles.arrow, index === count - 1 && styles.arrowOff]}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.xs, marginTop: 6 },
  thumb: { borderWidth: 1, borderColor: 'transparent', borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  thumbText: { fontSize: 14 },
  thumbIdle: { opacity: 0.45 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs, maxWidth: 320 },
  reason: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  reasonText: { ...font.caption, color: colors.textMuted },
  thanks: { ...font.caption, color: colors.textFaint, marginTop: 4 },
  versions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 6 },
  arrow: { ...font.heading, color: colors.textMuted, paddingHorizontal: 4 },
  arrowOff: { opacity: 0.25 },
  count: { ...font.caption, color: colors.textMuted, fontVariant: ['tabular-nums'] },
});
