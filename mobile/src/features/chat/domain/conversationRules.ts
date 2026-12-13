import { ChatMessage, ChatTurn, Conversation, isInFlight, Rating } from './Conversation';
import { ReplyEvent } from './ReplyEvent';

/**
 * Business rules for a conversation, as pure functions.
 *
 * No I/O, no framework, no clock or id generation of their own (callers pass
 * them in), so every rule is deterministic and unit-testable. Functions return
 * the same object when nothing changed, which lets the UI skip re-renders.
 */

export const DEFAULT_HISTORY_WINDOW = 30;

export function createConversation(
  id: string,
  characterId: string,
  greeting: string,
  messageId: string,
  now: number,
): Conversation {
  return {
    id,
    characterId,
    updatedAt: now,
    messages: [{ id: messageId, role: 'assistant', text: greeting, createdAt: now, status: 'done' }],
  };
}

/**
 * A chat the user hasn't written in yet holds only the greeting: show it in the
 * catalog's current language. Once they reply, the conversation is history and stays.
 */
export function refreshGreeting(convo: Conversation, greeting: string): Conversation {
  const [only, ...rest] = convo.messages;
  if (rest.length || !only || only.role !== 'assistant' || only.status !== 'done' || only.text === greeting) return convo;
  return { ...convo, messages: [{ ...only, text: greeting }] };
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
        const text = event.stopReason === 'refusal' && !m.text ? "Let's talk about something else." : m.text;
        return addVersion({ ...m, status: 'done', text });
      });

    case 'crisis':
      return updateReply(convo, event.requestId, (m) => ({ ...m, safety: { kind: 'crisis', helplines: event.helplines } }));

    case 'failed':
      return updateReply(convo, event.requestId, (m) => {
        if (!isInFlight(m)) return m;
        const error = { message: event.message, retryable: event.retryable, code: event.code };
        // A reply stopped by moderation must not leave its partial text on screen.
        return { ...m, status: 'error', error, ...(event.code === 'blocked_output' ? { text: '' } : {}) };
      });
  }
}

/** Replies kept per message when regenerating (PRD FR-4.2). */
export const MAX_VERSIONS = 3;

/** A regenerated reply finished: add it to the versions and select it. */
function addVersion(m: ChatMessage): ChatMessage {
  if (!m.versions) return m; // never regenerated: nothing to track
  const versions = [...m.versions, m.text].slice(-MAX_VERSIONS);
  return { ...m, versions, selectedVersion: versions.length - 1 };
}

/** Cancel locally right away (optimistic: don't wait for the server's ack). */
export function cancelReply(convo: Conversation, requestId: string): Conversation {
  return updateReply(convo, requestId, (m) => (isInFlight(m) ? { ...m, status: 'cancelled' } : m));
}

/** Every in-flight reply becomes a retryable error (connection lost, app restarted). */
export function failInFlight(convo: Conversation, message: string, code?: string): Conversation {
  if (!convo.messages.some(isInFlight)) return convo;
  return {
    ...convo,
    messages: convo.messages.map((m) =>
      isInFlight(m) ? { ...m, status: 'error', error: { message, retryable: true, ...(code ? { code } : {}) } } : m,
    ),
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
        ? { ...m, text: '', status: 'pending', requestId, lastSeq: undefined, error: undefined, safety: undefined }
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

function updateMessage(convo: Conversation, messageId: string, fn: (m: ChatMessage) => ChatMessage): Conversation {
  const idx = convo.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) return convo;
  const current = convo.messages[idx]!;
  const next = fn(current);
  if (next === current) return convo;
  const messages = convo.messages.slice();
  messages[idx] = next;
  return { ...convo, messages };
}

/** Only the latest reply, once finished, and never the greeting (there is nothing to answer). */
export function canRegenerate(convo: Conversation | undefined, messageId: string): boolean {
  if (!convo || hasReplyInFlight(convo)) return false;
  const last = convo.messages[convo.messages.length - 1];
  const hasUserTurn = convo.messages.some((m) => m.role === 'user');
  return (
    !!last &&
    last.id === messageId &&
    last.role === 'assistant' &&
    hasUserTurn &&
    (last.status === 'done' || last.status === 'cancelled') &&
    !last.reported
  );
}

/** Keep the current text as a version and stream a new one into the same bubble. */
export function prepareRegenerate(convo: Conversation, messageId: string, requestId: string): Conversation {
  return updateMessage(convo, messageId, (m) => {
    const previous = m.versions ?? (m.text ? [m.text] : []);
    return {
      ...m,
      versions: previous.slice(-(MAX_VERSIONS - 1)),
      selectedVersion: undefined,
      text: '',
      status: 'pending',
      requestId,
      lastSeq: undefined,
      error: undefined,
      rating: undefined,
      safety: undefined,
    };
  });
}

/** Swipe between versions; the selected one is what the model sees next. */
export function selectVersion(convo: Conversation, messageId: string, index: number): Conversation {
  return updateMessage(convo, messageId, (m) => {
    const text = m.versions?.[index];
    if (text === undefined || isInFlight(m) || index === m.selectedVersion) return m;
    return { ...m, text, selectedVersion: index, rating: undefined };
  });
}

/** Only the user's most recent message can be edited, and not while a reply is streaming. */
export function canEdit(convo: Conversation | undefined, messageId: string): boolean {
  if (!convo || hasReplyInFlight(convo)) return false;
  return convo.messages.findLast((m) => m.role === 'user')?.id === messageId;
}

/** Replace the last user message and everything after it, then ask for a fresh reply. */
export function prepareEdit(
  convo: Conversation,
  args: { messageId: string; text: string; requestId: string; replyMessageId: string; now: number },
): Conversation {
  const idx = convo.messages.findIndex((m) => m.id === args.messageId);
  if (idx === -1) return convo;
  const edited: ChatMessage = { ...convo.messages[idx]!, text: args.text };
  return {
    ...convo,
    updatedAt: args.now,
    messages: [
      ...convo.messages.slice(0, idx),
      edited,
      { id: args.replyMessageId, role: 'assistant', text: '', createdAt: args.now, status: 'pending', requestId: args.requestId },
    ],
  };
}

export function setRating(convo: Conversation, messageId: string, rating: Rating | undefined): Conversation {
  return updateMessage(convo, messageId, (m) =>
    m.role !== 'assistant' || m.status !== 'done' || m.rating === rating ? m : { ...m, rating },
  );
}

export function setReported(convo: Conversation, messageId: string, reported: boolean): Conversation {
  return updateMessage(convo, messageId, (m) => (m.role !== 'assistant' || !!m.reported === reported ? m : { ...m, reported }));
}

export function acknowledgeSafety(convo: Conversation, messageId: string): Conversation {
  return updateMessage(convo, messageId, (m) =>
    !m.safety || m.safety.acknowledged ? m : { ...m, safety: { ...m.safety, acknowledged: true } },
  );
}

/** What a report sends for review: the reported reply last, with up to four messages before it. */
export function reportExcerpt(convo: Conversation, messageId: string, size = 5): ChatTurn[] {
  const idx = convo.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) return [];
  return convo.messages
    .slice(0, idx + 1)
    .filter((m) => m.text.length > 0)
    .slice(-size)
    .map((m) => ({ role: m.role, content: m.text }));
}

/** PRD FR-1.6: suggest a break after an hour of continuous chat. */
export const BREAK_AFTER_MS = 60 * 60 * 1000;
/** A pause this long ends a run of chatting. */
export const BREAK_GAP_MS = 10 * 60 * 1000;

/**
 * Start time of the current run of chatting, if it has lasted long enough for a
 * break reminder; null otherwise. A run is user messages with no gap over 10 minutes.
 */
export function breakReminderDue(convo: Conversation | undefined, now: number): number | null {
  const times = convo?.messages.filter((m) => m.role === 'user').map((m) => m.createdAt) ?? [];
  const last = times[times.length - 1];
  if (last === undefined || now - last > BREAK_GAP_MS) return null;
  let start = last;
  for (let i = times.length - 2; i >= 0; i--) {
    const t = times[i]!;
    if (start - t > BREAK_GAP_MS) break;
    start = t;
  }
  return now - start >= BREAK_AFTER_MS ? start : null;
}
