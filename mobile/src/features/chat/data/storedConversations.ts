import { ChatMessage, Conversation, ConversationMap, Helpline, MessageStatus, SafetyNotice } from '../domain/Conversation';

/**
 * Messages kept per conversation on disk. Android's AsyncStorage fails on very
 * large values, so unbounded history would eventually make saves fail silently.
 */
export const MAX_STORED_MESSAGES = 200;

const STATUSES: readonly MessageStatus[] = ['pending', 'streaming', 'done', 'cancelled', 'error'];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function toHelpline(raw: unknown): Helpline | null {
  if (!isObject(raw) || typeof raw.name !== 'string') return null;
  return {
    name: raw.name,
    ...(typeof raw.phone === 'string' ? { phone: raw.phone } : {}),
    ...(typeof raw.url === 'string' && raw.url.startsWith('https://') ? { url: raw.url } : {}),
  };
}

function toSafety(raw: unknown): SafetyNotice | undefined {
  if (!isObject(raw) || raw.kind !== 'crisis' || !Array.isArray(raw.helplines)) return undefined;
  const helplines = raw.helplines.map(toHelpline).filter((h): h is Helpline => h !== null);
  return helplines.length
    ? { kind: 'crisis', helplines, ...(raw.acknowledged === true ? { acknowledged: true } : {}) }
    : undefined;
}

function toVersions(raw: unknown, selected: unknown): Pick<ChatMessage, 'versions' | 'selectedVersion'> {
  if (!Array.isArray(raw) || raw.length === 0 || !raw.every((v) => typeof v === 'string')) return {};
  const versions = raw.slice(-3) as string[];
  const index =
    typeof selected === 'number' && Number.isInteger(selected) && selected >= 0 && selected < versions.length
      ? selected
      : undefined;
  return { versions, ...(index !== undefined ? { selectedVersion: index } : {}) };
}

function toMessage(raw: unknown): ChatMessage | null {
  if (!isObject(raw)) return null;
  const { id, role, text, createdAt, status, requestId, lastSeq, error, versions, selectedVersion, rating, reported, safety } =
    raw;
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
      ? {
          error: {
            message: error.message,
            retryable: error.retryable !== false,
            ...(typeof error.code === 'string' ? { code: error.code } : {}),
          },
        }
      : {}),
    ...toVersions(versions, selectedVersion),
    ...(rating === 1 || rating === -1 ? { rating } : {}),
    ...(reported === true ? { reported: true } : {}),
    ...(toSafety(safety) ? { safety: toSafety(safety) } : {}),
  };
}

/**
 * Storage is outside our control (older app versions, partial writes, manual
 * edits), so read it like untrusted input: keep what is valid, drop the rest.
 *
 * `raw` maps conversation id to stored chat. Chats saved before F7 were keyed by
 * character and had no id or characterId of their own: the key serves as both.
 */
export function sanitiseStoredConversations(raw: unknown): ConversationMap {
  if (!isObject(raw)) return {};
  const result: Record<string, Conversation> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!isObject(value) || !Array.isArray(value.messages)) continue;
    const messages = value.messages.map(toMessage).filter((m): m is ChatMessage => m !== null);
    if (messages.length === 0) continue;
    result[id] = {
      id,
      characterId: typeof value.characterId === 'string' && value.characterId ? value.characterId : id,
      messages,
      updatedAt: typeof value.updatedAt === 'number' ? value.updatedAt : (messages[messages.length - 1]?.createdAt ?? 0),
      ...(value.pinned === true ? { pinned: true } : {}),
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
