import { HISTORY_WINDOW } from '@/core/config';
import { ServerFrame, WireTurn } from '@/core/realtime/protocol';

import { ChatMessage, Conversation, isInFlight, newId } from './model';

/**
 * Pure state transitions for one conversation. No I/O, no React: trivially
 * unit-testable, and the same rules apply whether frames come from the network,
 * a test, or a replay.
 */

export function createConversation(characterId: string, greeting: string, now = Date.now()): Conversation {
  return {
    characterId,
    updatedAt: now,
    messages: [{ id: newId('m_'), role: 'assistant', text: greeting, createdAt: now, status: 'done' }],
  };
}

/** Append the user's message plus an assistant placeholder for the reply. */
export function addUserTurn(
  convo: Conversation,
  text: string,
  requestId: string,
  now = Date.now(),
): Conversation {
  return {
    ...convo,
    updatedAt: now,
    messages: [
      ...convo.messages,
      { id: newId('m_'), role: 'user', text, createdAt: now, status: 'done' },
      { id: newId('m_'), role: 'assistant', text: '', createdAt: now, status: 'pending', requestId },
    ],
  };
}

/** History to send to the server: completed messages only, most recent window. */
export function toWireHistory(convo: Conversation, window = HISTORY_WINDOW): WireTurn[] {
  return convo.messages
    .filter((m) => m.role === 'user' || (m.status === 'done' && m.text.length > 0))
    .slice(-window)
    .map((m) => ({ role: m.role, content: m.text }));
}

function updateByRequest(
  convo: Conversation,
  requestId: string,
  fn: (m: ChatMessage) => ChatMessage,
): Conversation {
  const idx = convo.messages.findIndex((m) => m.requestId === requestId);
  if (idx === -1) return convo;
  const current = convo.messages[idx]!;
  const next = fn(current);
  if (next === current) return convo; // keep reference equality: no re-render
  const messages = convo.messages.slice();
  messages[idx] = next;
  return { ...convo, messages, updatedAt: Date.now() };
}

export function applyServerFrame(convo: Conversation, frame: ServerFrame): Conversation {
  switch (frame.type) {
    case 'chat.started':
      return updateByRequest(convo, frame.request_id, (m) =>
        m.status === 'pending' ? { ...m, status: 'streaming' } : m,
      );

    case 'chat.delta':
      return updateByRequest(convo, frame.request_id, (m) => {
        if (!isInFlight(m)) return m; // late frame after cancel/error
        if (m.lastSeq !== undefined && frame.seq <= m.lastSeq) return m; // duplicate
        return { ...m, status: 'streaming', text: m.text + frame.text, lastSeq: frame.seq };
      });

    case 'chat.completed':
      return updateByRequest(convo, frame.request_id, (m) => {
        if (!isInFlight(m)) return m;
        if (frame.stop_reason === 'cancelled') return { ...m, status: 'cancelled' };
        if (frame.stop_reason === 'refusal' && !m.text) {
          return { ...m, status: 'done', text: "Let's talk about something else." };
        }
        return { ...m, status: 'done' };
      });

    case 'chat.error': {
      const rid = frame.request_id;
      if (!rid) return convo;
      return updateByRequest(convo, rid, (m) =>
        isInFlight(m) ? { ...m, status: 'error', error: { message: frame.message, retryable: frame.retryable } } : m,
      );
    }

    case 'pong':
      return convo;
  }
}

/** Mark the reply as cancelled locally (optimistic: don't wait for the server). */
export function cancelRequest(convo: Conversation, requestId: string): Conversation {
  return updateByRequest(convo, requestId, (m) => (isInFlight(m) ? { ...m, status: 'cancelled' } : m));
}

/** Connection dropped: the server abandons in-flight generations, so surface a retry. */
export function failInFlight(convo: Conversation, message: string): Conversation {
  if (!convo.messages.some(isInFlight)) return convo;
  return {
    ...convo,
    messages: convo.messages.map((m) =>
      isInFlight(m) ? { ...m, status: 'error', error: { message, retryable: true } } : m,
    ),
  };
}

/** Drop a failed reply and re-arm it with a new request id. */
export function prepareRetry(convo: Conversation, messageId: string, newRequestId: string): Conversation {
  return {
    ...convo,
    messages: convo.messages.map((m) =>
      m.id === messageId
        ? { ...m, text: '', status: 'pending', requestId: newRequestId, lastSeq: undefined, error: undefined }
        : m,
    ),
  };
}

export function activeRequestId(convo: Conversation | undefined): string | undefined {
  return convo?.messages.find(isInFlight)?.requestId;
}
