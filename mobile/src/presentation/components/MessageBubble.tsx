import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChatMessage } from '@/domain/entities/Conversation';

import { colors, font, radius, spacing, withAlpha } from '../theme/theme';
import { TypingDots } from './TypingDots';

interface Props {
  message: ChatMessage;
  accent: string;
  canRetry: boolean;
  onRetry: (messageId: string) => void;
}

/**
 * Memoised on the message object. The reducer only replaces the message that
 * changed, so while a reply streams only the last bubble re-renders.
 */
export const MessageBubble = memo(function MessageBubble({ message, accent, canRetry, onRetry }: Props) {
  const isUser = message.role === 'user';
  const { status } = message;

  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowBot]}>
      <View
        style={[
          styles.bubble,
          isUser
            ? [styles.user, { backgroundColor: accent }]
            : [styles.bot, status === 'error' && { borderColor: withAlpha(colors.danger, 0.6) }],
        ]}
      >
        {status === 'pending' ? (
          <TypingDots />
        ) : (
          <Text style={[styles.text, isUser && styles.userText]} selectable>
            {message.text}
            {status === 'streaming' ? <Text style={{ color: accent }}> ▍</Text> : null}
          </Text>
        )}
      </View>

      {status === 'cancelled' ? <Text style={styles.meta}>Stopped</Text> : null}

      {status === 'error' ? (
        <View style={styles.errorRow}>
          <Text style={[styles.meta, { color: colors.danger }]}>{message.error?.message ?? 'Failed'}</Text>
          {canRetry && message.error?.retryable !== false ? (
            <Pressable
              onPress={() => onRetry(message.id)}
              accessibilityRole="button"
              accessibilityLabel="Retry reply"
              hitSlop={8}
            >
              <Text style={[styles.meta, styles.retry, { color: accent }]}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, maxWidth: '100%' },
  rowUser: { alignItems: 'flex-end' },
  rowBot: { alignItems: 'flex-start' },
  bubble: { maxWidth: '82%', paddingHorizontal: spacing.md + 2, paddingVertical: spacing.sm + 2, borderRadius: radius.lg },
  user: { borderBottomRightRadius: radius.sm },
  bot: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: radius.sm },
  text: { ...font.body, color: colors.text },
  userText: { color: '#FFFFFF' },
  meta: { ...font.caption, color: colors.textFaint, marginTop: 4 },
  errorRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  retry: { fontWeight: '700' },
});
