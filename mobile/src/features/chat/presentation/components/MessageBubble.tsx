import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { ChatMessage, Rating } from '../../domain/Conversation';
import { RatingReason } from '../../domain/ports';

import { VoiceWave } from '@/shared/ui/components/VoiceWave';
import { replyErrorText, useT } from '@/shared/i18n';
import { haptics } from '@/shared/ui/haptics';
import { Entrance } from '@/shared/ui/motion/Entrance';
import { colors, depth, font, mix, radius, spacing, withAlpha } from '@/shared/ui/theme';
import { CrisisCard } from './CrisisCard';
import { RatingButtons, VersionSwitcher } from './ReplyFeedback';
import { TypingDots } from './TypingDots';

interface Props {
  message: ChatMessage;
  accent: string;
  canRetry: boolean;
  /** Animate in: only for messages that arrive while the screen is open. */
  animate: boolean;
  onRetry: (messageId: string) => void;
  /** This reply is being read aloud right now. */
  speaking: boolean;
  /** Show the Listen control (on the latest reply and the one being read). */
  showListen: boolean;
  /** Read this reply aloud, or stop it. */
  onSpeak: (message: ChatMessage) => void;
  /** Open the actions sheet (copy, edit, regenerate, report). */
  onActions: (message: ChatMessage) => void;
  /** Show rating and version controls (latest finished reply only). */
  showFeedback: boolean;
  onRate: (messageId: string, value: Rating, reasons: RatingReason[]) => void;
  onSelectVersion: (messageId: string, index: number) => void;
  onAcknowledgeSafety: (messageId: string) => void;
  /** A report on this message can still be undone. */
  canUndoReport: boolean;
  onUndoReport: (messageId: string) => void;
}

/**
 * Memoised on the message object. The domain rules only replace the message
 * that changed, so while a reply streams only the last bubble re-renders.
 */
export const MessageBubble = memo(function MessageBubble({
  message,
  accent,
  canRetry,
  animate,
  onRetry,
  speaking,
  showListen,
  onSpeak,
  onActions,
  showFeedback,
  onRate,
  onSelectVersion,
  onAcknowledgeSafety,
  canUndoReport,
  onUndoReport,
}: Props) {
  const t = useT();
  const isUser = message.role === 'user';
  const { status } = message;
  const settled = status === 'done' || status === 'cancelled' || status === 'error';
  const openActions = () => {
    if (!settled || (!isUser && !message.text)) return;
    haptics.send();
    onActions(message);
  };
  const a11yActions = settled ? [{ name: 'longpress' as const, label: t('chat.messageActions') }] : undefined;

  if (message.reported) {
    return (
      <View style={[styles.row, styles.rowBot]}>
        <View style={styles.reported}>
          <Text style={styles.meta}>{t('chat.reported')}</Text>
          {canUndoReport ? (
            <Pressable onPress={() => onUndoReport(message.id)} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.meta, { color: accent, fontWeight: '700' }]}>{t('common.undo')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  const retry = () => {
    haptics.select();
    onRetry(message.id);
  };

  const canListen = !isUser && status === 'done' && message.text.length > 0;
  const listen = () => {
    haptics.select();
    onSpeak(message);
  };

  return (
    <Entrance
      variant={isUser ? 'fromRight' : 'fromLeft'}
      skip={!animate}
      style={[styles.row, isUser ? styles.rowUser : styles.rowBot]}
    >
      {isUser ? (
        <Pressable
          onLongPress={openActions}
          delayLongPress={350}
          accessibilityActions={a11yActions}
          onAccessibilityAction={openActions}
          accessibilityHint={t('chat.longPress')}
          style={[styles.bubble, styles.user, { borderColor: withAlpha(accent, 0.55), boxShadow: depth.glow(accent, 22, 0.3) }]}
        >
          <LinearGradient
            colors={[mix(accent, colors.surface, 0.45), mix(accent, colors.bg, 0.62)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text style={[styles.text, styles.userText]}>{message.text}</Text>
        </Pressable>
      ) : status === 'error' && !message.text ? null : (
        <Pressable
          onLongPress={openActions}
          delayLongPress={350}
          accessibilityActions={a11yActions}
          onAccessibilityAction={openActions}
          accessibilityHint={settled ? t('chat.longPress') : undefined}
          style={[
            styles.bubble,
            styles.bot,
            { borderTopColor: withAlpha(accent, 0.35) },
            status === 'error' && { borderColor: withAlpha(colors.danger, 0.6) },
          ]}
        >
          {status === 'pending' ? (
            <TypingDots color={accent} />
          ) : (
            <Text style={styles.text}>
              {message.text}
              {status === 'streaming' ? <Caret color={accent} /> : null}
            </Text>
          )}
        </Pressable>
      )}

      {message.safety ? <CrisisCard notice={message.safety} onAcknowledge={() => onAcknowledgeSafety(message.id)} /> : null}

      {!isUser && status === 'done' && message.versions && message.versions.length > 1 ? (
        <VersionSwitcher
          index={message.selectedVersion ?? message.versions.length - 1}
          count={message.versions.length}
          onSelect={(i) => onSelectVersion(message.id, i)}
        />
      ) : null}

      {canListen && (showListen || speaking) ? (
        <Pressable
          onPress={listen}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={speaking ? t('chat.stopReading') : t('chat.readAloud')}
          style={[styles.listen, speaking && { borderColor: withAlpha(accent, 0.5), backgroundColor: withAlpha(accent, 0.12) }]}
        >
          <VoiceWave color={speaking ? accent : colors.textFaint} active={speaking} height={10} />
          <Text style={[styles.listenText, speaking && { color: accent }]}>
            {speaking ? t('chat.stopListening') : t('chat.listen')}
          </Text>
        </Pressable>
      ) : null}

      {showFeedback && canListen ? (
        <RatingButtons rating={message.rating} accent={accent} onRate={(v, r) => onRate(message.id, v, r)} />
      ) : null}

      {status === 'cancelled' ? <Text style={styles.meta}>{t('chat.stopped')}</Text> : null}

      {status === 'error' ? (
        <View style={styles.errorRow}>
          <Text style={[styles.meta, { color: colors.danger }]}>{replyErrorText(message.error?.code)}</Text>
          {canRetry && message.error?.retryable !== false ? (
            <Pressable
              onPress={retry}
              accessibilityRole="button"
              accessibilityLabel={t('chat.retryReply')}
              hitSlop={8}
              style={[styles.retry, { borderColor: withAlpha(accent, 0.5), backgroundColor: withAlpha(accent, 0.12) }]}
            >
              <Text style={[styles.retryText, { color: accent }]}>{t('chat.retryLabel')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Entrance>
  );
});

/** Blinking block caret at the end of a streaming reply. */
function Caret({ color }: { color: string }) {
  const reduceMotion = useReducedMotion();
  const blink = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    blink.value = withRepeat(withTiming(0.2, { duration: 450, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(blink);
  }, [reduceMotion, blink]);
  const style = useAnimatedStyle(() => ({ opacity: blink.value }));
  return <Animated.Text style={[{ color }, style]}> ▍</Animated.Text>;
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.lg, paddingVertical: 5, maxWidth: '100%' },
  rowUser: { alignItems: 'flex-end' },
  rowBot: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: spacing.md + 3,
    paddingVertical: spacing.sm + 3,
    borderRadius: radius.lg,
  },
  user: { borderBottomRightRadius: 6, borderWidth: 1, overflow: 'hidden' },
  bot: {
    backgroundColor: withAlpha(colors.surface, 0.88),
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 6,
    boxShadow: depth.raised,
  },
  text: { ...font.body, color: colors.text },
  userText: { color: '#FFFFFF', fontWeight: '500' },
  meta: { ...font.caption, color: colors.textFaint, marginTop: 6 },
  errorRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', marginTop: 2 },
  retry: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4, marginTop: 6 },
  retryText: { ...font.caption, fontWeight: '700' },
  listen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  listenText: { ...font.caption, fontWeight: '600', color: colors.textFaint },
  reported: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
});
