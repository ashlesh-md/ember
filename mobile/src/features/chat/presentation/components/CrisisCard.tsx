import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing } from '@/shared/ui/theme';

import { SafetyNotice } from '../../domain/Conversation';

/** Seconds before "I'm safe for now" can be tapped (UX spec 3.3). */
const HOLD_SECONDS = 5;

/**
 * PRD FR-1.3. Calm, neutral colours (not the character's accent, not alarm red).
 * The chat stays usable underneath; the card just makes help one tap away.
 */
export function CrisisCard({ notice, onAcknowledge }: { notice: SafetyNotice; onAcknowledge: () => void }) {
  const [remaining, setRemaining] = useState(HOLD_SECONDS);

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(t);
  }, [remaining]);

  if (notice.acknowledged) {
    return (
      <Text style={styles.collapsed} onPress={() => void openFirst(notice)} accessibilityRole="link">
        Need to talk to someone? Helplines are here any time.
      </Text>
    );
  }

  return (
    <View style={styles.card} accessibilityLiveRegion="assertive" accessibilityRole="alert">
      <Text style={styles.title}>It sounds like things are really hard right now.</Text>
      <Text style={styles.body}>You don’t have to go through this alone. Talking to someone can help.</Text>
      {notice.helplines.map((h) => (
        <Pressable
          key={h.name}
          onPress={() => {
            haptics.select();
            void open(h);
          }}
          accessibilityRole={h.phone ? 'button' : 'link'}
          accessibilityLabel={h.phone ? `Call ${h.name}, ${h.phone}` : h.name}
          style={({ pressed }) => [styles.line, pressed && styles.linePressed]}
        >
          <Text style={styles.lineName}>{h.name}</Text>
          {h.phone ? <Text style={styles.linePhone}>{h.phone}</Text> : <Text style={styles.linePhone}>Open ›</Text>}
        </Pressable>
      ))}
      <Pressable
        onPress={() => {
          haptics.select();
          onAcknowledge();
        }}
        disabled={remaining > 0}
        accessibilityRole="button"
        accessibilityState={{ disabled: remaining > 0 }}
        accessibilityLabel={remaining > 0 ? `I'm safe for now, available in ${remaining} seconds` : "I'm safe for now"}
        style={[styles.safe, remaining > 0 && styles.safeWaiting]}
      >
        <Text style={styles.safeText}>{remaining > 0 ? `I'm safe for now (${remaining})` : "I'm safe for now"}</Text>
      </Pressable>
    </View>
  );
}

function open(h: SafetyNotice['helplines'][number]): Promise<unknown> {
  if (h.phone) return Linking.openURL(`tel:${h.phone.replace(/\s/g, '')}`).catch(() => undefined);
  if (h.url) return Linking.openURL(h.url).catch(() => undefined);
  return Promise.resolve();
}

function openFirst(notice: SafetyNotice): Promise<unknown> {
  const first = notice.helplines[0];
  return first ? open(first) : Promise.resolve();
}

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.sm,
    width: '100%',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderBright,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  title: { ...font.heading, color: colors.text },
  body: { ...font.body, color: colors.textMuted },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  linePressed: { backgroundColor: colors.border },
  lineName: { ...font.body, color: colors.text, fontWeight: '600', flexShrink: 1 },
  linePhone: { ...font.heading, color: colors.success },
  safe: { alignSelf: 'flex-start', paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderBright },
  safeWaiting: { opacity: 0.5 },
  safeText: { ...font.caption, color: colors.text, fontWeight: '600' },
  collapsed: { ...font.caption, color: colors.textMuted, marginTop: 6, textDecorationLine: 'underline' },
});
