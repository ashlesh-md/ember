import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { Orb } from '@/shared/ui/components/Orb';
import { VoiceWave } from '@/shared/ui/components/VoiceWave';
import { t, useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { colors, font, radius, spacing, withAlpha } from '@/shared/ui/theme';

import { ConversationState } from '../../application/conversationMode';

interface Props {
  state: ConversationState;
  name: string;
  emoji: string;
  accent: string;
  /** The reply being read aloud, shown under the orb while it speaks. */
  replyText?: string;
  onTap: () => void;
  onClose: () => void;
}

/** What the orb is doing, in words (also read out by screen readers). */
export function phaseLabel({ phase, notice, transcript }: ConversationState): {
  title: string;
  hint: string;
} {
  switch (phase) {
    case 'listening':
      return transcript
        ? { title: t('voice.listening'), hint: t('voice.pauseToSend') }
        : { title: t('voice.listening'), hint: t('voice.saySomething') };
    case 'thinking':
      return { title: t('voice.thinking'), hint: t('voice.tapToCancel') };
    case 'speaking':
      return { title: t('voice.speaking'), hint: t('voice.tapToInterrupt') };
    case 'paused':
      return {
        title: t('voice.paused'),
        hint: notice === 'interrupted' ? t('voice.interrupted') : t('voice.tapToResume'),
      };
    default:
      return { title: '', hint: '' };
  }
}

/**
 * Hands-free conversation (PRD FR-5.2): a big orb that listens, thinks and
 * speaks, with the words so far under it. Tap the orb to send now, interrupt
 * or resume; End goes back to the chat, where the whole exchange is kept.
 */
export function ConversationMode({ state, name, emoji, accent, replyText, onTap, onClose }: Props) {
  const tr = useT(); // subscribes to language changes; phaseLabel reads the same translations
  const { phase, transcript } = state;
  const { title, hint } = phaseLabel(state);
  const live = phase === 'listening' || phase === 'speaking';
  const words = phase === 'speaking' || phase === 'thinking' ? replyText : transcript;

  return (
    <Modal visible={phase !== 'idle'} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={styles.screen}>
        <AuroraBackground tints={[accent, accent]} intensity={phase === 'paused' ? 0.4 : 1} />
        <SafeAreaView style={styles.safe}>
          <View style={styles.top}>
            <View>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.caption}>{tr('voice.title')}</Text>
            </View>
            <Pressable
              onPress={() => {
                haptics.select();
                onClose();
              }}
              hitSlop={10}
              style={styles.end}
              accessibilityRole="button"
              accessibilityLabel={tr('voice.endLabel')}
            >
              <Text style={styles.endText}>{tr('voice.end')}</Text>
            </Pressable>
          </View>

          <View style={styles.middle}>
            <Pressable
              onPress={() => {
                haptics.select();
                onTap();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${title}. ${hint}`}
              style={({ pressed }) => [styles.orb, { opacity: phase === 'paused' ? 0.55 : pressed ? 0.85 : 1 }]}
            >
              <Orb emoji={emoji} color={accent} size={180} active={phase === 'speaking' || phase === 'thinking'} />
            </Pressable>
            <View style={styles.status} accessibilityLiveRegion="polite">
              <VoiceWave color={live ? accent : colors.textFaint} active={live} height={18} />
              <Text style={[styles.title, live && { color: accent }]}>{title}</Text>
            </View>
            <Text style={styles.words} numberOfLines={5}>
              {words ? lastSentences(words) : ' '}
            </Text>
          </View>

          <Text style={styles.hint}>{hint}</Text>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

/** Long replies scroll by; the end is what is being said now. */
function lastSentences(text: string, max = 220): string {
  return text.length <= max ? text : `…${text.slice(text.length - max).replace(/^\S*\s/, '')}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1, paddingHorizontal: spacing.xl },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.md,
  },
  name: { ...font.heading, color: colors.text },
  caption: { ...font.caption, color: colors.textFaint },
  end: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderBright,
    backgroundColor: withAlpha(colors.surface, 0.8),
  },
  endText: { ...font.body, color: colors.text, fontWeight: '700' },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  orb: { padding: spacing.lg },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...font.heading, color: colors.textMuted },
  words: {
    ...font.body,
    color: colors.text,
    textAlign: 'center',
    minHeight: 110,
  },
  hint: {
    ...font.caption,
    color: colors.textMuted,
    textAlign: 'center',
    paddingBottom: spacing.xl,
  },
});
