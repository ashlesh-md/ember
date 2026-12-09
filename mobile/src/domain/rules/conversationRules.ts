import { ChatMessage, ChatTurn, Conversation, isInFlight } from '../entities/Conversation';
import { ReplyEvent } from '../entities/ReplyEvent';

/**
 * Business rules for a conversation, as pure functions.
 *
 * No I/O, no framework, no clock or id generation of their own (callers pass
 * them in), so every rule is deterministic and unit-testable. Functions return
 * the same object when nothing changed, which lets the UI skip re-renders.
 */

export const DEFAULT_HISTORY_WINDOW = 30;

export function createConversation(characterId: string, greeting: string, messageId: string, now: number): Conversation {
  return {
    characterId,
    updatedAt: now,
    messages: [{ id: messageId, role: 'assistant', text: greeting, createdAt: now, status: 'done' }],
  };
}

export function hasReplyInFlight(convo: Conversation | undefined): boolean {
  return !!convo?.messages.some(isInFlight);
}

export function activeRequestId(convo: Conversation | undefined): string | undefined {
  return convo?.messages.find(isInFlight)?.requestId;
}

/** Append the user's message and a pending assistant placeholder for the reply. */
export function addUserTurn(
  convo: Conversation,
  args: { text: string; requestId: string; userMessageId: string; replyMessageId: string; now: number },
): Conversation {
  const { text, requestId, userMessageId, replyMessageId, now } = args;
  return {
    ...convo,
    updatedAt: now,
    messages: [
      ...convo.messages,
      { id: userMessageId, role: 'user', text, createdAt: now, status: 'done' },
      { id: replyMessageId, role: 'assistant', text: '', createdAt: now, status: 'pending', requestId },
    ],
  };
}

/** Context for the model: user messages and completed replies, most recent window. */
export function toHistory(convo: Conversation, window = DEFAULT_HISTORY_WINDOW): ChatTurn[] {
  return convo.messages
    .filter((m) => m.role === 'user' || (m.status === 'done' && m.text.length > 0))
    .slice(-window)
    .map((m) => ({ role: m.role, content: m.text }));
}

function updateReply(convo: Conversation, requestId: string, fn: (m: ChatMessage) => ChatMessage): Conversation {
  const idx = convo.messages.findIndex((m) => m.requestId === requestId);
  if (idx === -1) return convo;
  const current = convo.messages[idx]!;
  const next = fn(current);
  if (next === current) return convo;
  const messages = convo.messages.slice();
  messages[idx] = next;
  return { ...convo, messages };
}

export function applyReplyEvent(convo: Conversation, event: ReplyEvent): Conversation {
  switch (event.kind) {
    case 'started':
      return updateReply(convo, event.requestId, (m) => (m.status === 'pending' ? { ...m, status: 'streaming' } : m));

    case 'delta':
      return updateReply(convo, event.requestId, (m) => {
        if (!isInFlight(m)) return m; // late frame after cancel / error
        if (m.lastSeq !== undefined && event.seq <= m.lastSeq) return m; // duplicate
        return { ...m, status: 'streaming', text: m.text + event.text, lastSeq: event.seq };
      });

    case 'completed':
      return updateReply(convo, event.requestId, (m) => {
        if (!isInFlight(m)) return m;
        if (event.stopReason === 'cancelled') return { ...m, status: 'cancelled' };
        if (event.stopReason === 'refusal' && !m.text) {
          return { ...m, status: 'done', text: "Let's talk about something else." };
        }
        return { ...m, status: 'done' };
      });

    case 'failed':
      return updateReply(convo, event.requestId, (m) =>
        isInFlight(m) ? { ...m, status: 'error', error: { message: event.message, retryable: event.retryable } } : m,
      );
  }
}

/** Cancel locally right away (optimistic: don't wait for the server's ack). */
export function cancelReply(convo: Conversation, requestId: string): Conversation {
  return updateReply(convo, requestId, (m) => (isInFlight(m) ? { ...m, status: 'cancelled' } : m));
}

/** Every in-flight reply becomes a retryable error (connection lost, app restarted). */
export function failInFlight(convo: Conversation, message: string): Conversation {
  if (!convo.messages.some(isInFlight)) return convo;
  return {
    ...convo,
    messages: convo.messages.map((m) => (isInFlight(m) ? { ...m, status: 'error', error: { message, retryable: true } } : m)),
  };
}

/** Only the latest reply can be retried, and only if it failed retryably. */
export function canRetry(convo: Conversation | undefined, messageId: string): boolean {
  const last = convo?.messages[convo.messages.length - 1];
  return !!last && last.id === messageId && last.status === 'error' && last.error?.retryable !== false;
}

/** Re-arm a failed reply with a new request id. */
export function prepareRetry(convo: Conversation, messageId: string, requestId: string): Conversation {
  return {
    ...convo,
    messages: convo.messages.map((m) =>
      m.id === messageId
        ? { ...m, text: '', status: 'pending', requestId, lastSeq: undefined, error: undefined }
        : m,
    ),
  };
}

/** Text a user is allowed to send: trimmed, non-empty, bounded. */
export const MAX_MESSAGE_LENGTH = 2000;
export function normaliseUserText(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, MAX_MESSAGE_LENGTH);
}
