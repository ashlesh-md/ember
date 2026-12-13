import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/shared/i18n';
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
  const t = useT();
  const [remaining, setRemaining] = useState(HOLD_SECONDS);

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(t);
  }, [remaining]);

  if (notice.acknowledged) {
    return (
      <Text style={styles.collapsed} onPress={() => void openFirst(notice)} accessibilityRole="link">
        {t('crisis.collapsed')}
      </Text>
    );
  }

  return (
    <View style={styles.card} accessibilityLiveRegion="assertive" accessibilityRole="alert">
      <Text style={styles.title}>{t('crisis.title')}</Text>
      <Text style={styles.body}>{t('crisis.body')}</Text>
      {notice.helplines.map((h) => (
        <Pressable
          key={h.name}
          onPress={() => {
            haptics.select();
            void open(h);
          }}
          accessibilityRole={h.phone ? 'button' : 'link'}
          accessibilityLabel={h.phone ? t('crisis.call', { name: h.name, phone: h.phone }) : h.name}
          style={({ pressed }) => [styles.line, pressed && styles.linePressed]}
        >
          <Text style={styles.lineName}>{h.name}</Text>
          {h.phone ? <Text style={styles.linePhone}>{h.phone}</Text> : <Text style={styles.linePhone}>{t('crisis.open')}</Text>}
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
        accessibilityLabel={remaining > 0 ? t('crisis.safeIn', { seconds: remaining }) : t('crisis.safe')}
        style={[styles.safe, remaining > 0 && styles.safeWaiting]}
      >
        <Text style={styles.safeText}>
          {remaining > 0 ? t('crisis.safeCountdown', { seconds: remaining }) : t('crisis.safe')}
        </Text>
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
  safe: {
    alignSelf: 'flex-start',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderBright,
  },
  safeWaiting: { opacity: 0.5 },
  safeText: { ...font.caption, color: colors.text, fontWeight: '600' },
  collapsed: { ...font.caption, color: colors.textMuted, marginTop: 6, textDecorationLine: 'underline' },
});
