import { ChatMessage, Conversation, ConversationMap, MessageStatus } from '../domain/Conversation';

/**
 * Messages kept per conversation on disk. All chats live under one storage
 * key, and Android's AsyncStorage fails on very large values, so unbounded
 * history would eventually make every save fail silently.
 */
export const MAX_STORED_MESSAGES = 200;

const STATUSES: readonly MessageStatus[] = ['pending', 'streaming', 'done', 'cancelled', 'error'];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function toMessage(raw: unknown): ChatMessage | null {
  if (!isObject(raw)) return null;
  const { id, role, text, createdAt, status, requestId, lastSeq, error } = raw;
  if (typeof id !== 'string' || (role !== 'user' && role !== 'assistant')) return null;
  if (typeof text !== 'string' || typeof createdAt !== 'number' || !STATUSES.includes(status as MessageStatus)) return null;
  return {
    id,
    role,
    text,
    createdAt,
    status: status as MessageStatus,
    ...(typeof requestId === 'string' ? { requestId } : {}),
    ...(typeof lastSeq === 'number' ? { lastSeq } : {}),
    ...(isObject(error) && typeof error.message === 'string'
      ? { error: { message: error.message, retryable: error.retryable !== false } }
      : {}),
  };
}

/**
 * Storage is outside our control (older app versions, partial writes, manual
 * edits), so read it like untrusted input: keep what is valid, drop the rest.
 */
export function sanitiseStoredConversations(raw: unknown): ConversationMap {
  if (!isObject(raw)) return {};
  const result: Record<string, Conversation> = {};
  for (const [characterId, value] of Object.entries(raw)) {
    if (!isObject(value) || !Array.isArray(value.messages)) continue;
    const messages = value.messages.map(toMessage).filter((m): m is ChatMessage => m !== null);
    if (messages.length === 0) continue;
    result[characterId] = {
      characterId,
      messages,
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : (messages[messages.length - 1]?.createdAt ?? 0),
    };
  }
  return result;
}

/** Keep the newest messages of each conversation, so the stored blob stays bounded. */
export function capForStorage(conversations: ConversationMap, max = MAX_STORED_MESSAGES): ConversationMap {
  let changed = false;
  const result: Record<string, Conversation> = {};
  for (const [id, convo] of Object.entries(conversations)) {
    if (convo.messages.length > max) {
      changed = true;
      result[id] = { ...convo, messages: convo.messages.slice(-max) };
    } else {
      result[id] = convo;
    }
  }
  return changed ? result : conversations;
}
