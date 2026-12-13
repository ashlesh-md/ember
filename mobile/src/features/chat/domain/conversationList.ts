import { Conversation, ConversationMap } from './Conversation';

/** Rules for the chat list and search (PRD FR-7.1 to FR-7.3). Pure functions over the conversation map. */

/** A chat the user has written in. A chat holding only the greeting isn't history yet. */
export function hasUserTurn(convo: Conversation | undefined): boolean {
  return !!convo?.messages.some((m) => m.role === 'user');
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Auto title: the first thing the user said, on one line, cut at a word boundary. */
export function conversationTitle(convo: Conversation, max = 48): string | undefined {
  const first = convo.messages.find((m) => m.role === 'user' && m.text.trim());
  if (!first) return undefined;
  const text = oneLine(first.text);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Pinned first, then most recently active. */
const byPinThenRecent = (a: Conversation, b: Conversation) =>
  Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt;

/** The chat list: chats with something said in them, optionally for one character. */
export function listConversations(all: ConversationMap, characterId?: string): Conversation[] {
  return Object.values(all)
    .filter((c) => (!characterId || c.characterId === characterId) && hasUserTurn(c))
    .sort(byPinThenRecent);
}

/** The chat a character opens on: the most recently active one, even if it's still empty. */
export function latestFor(all: ConversationMap, characterId: string): Conversation | undefined {
  let latest: Conversation | undefined;
  for (const c of Object.values(all)) {
    if (c.characterId === characterId && (!latest || c.updatedAt > latest.updatedAt)) latest = c;
  }
  return latest;
}

export interface SearchHit {
  readonly conversationId: string;
  readonly characterId: string;
  readonly messageId: string;
  /** The matching message, trimmed around the match. */
  readonly snippet: string;
  readonly updatedAt: number;
}

const SNIPPET_MAX = 120;
const SNIPPET_LEAD = 40;

// Case-insensitive and width-insensitive; Devanagari has no case, so it matches as typed.
const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase();

/** Trim a one-line message to a window that starts a little before the match. */
function snippet(flat: string, at: number): string {
  if (flat.length <= SNIPPET_MAX) return flat;
  const start = Math.max(0, at - SNIPPET_LEAD);
  const end = Math.min(flat.length, start + SNIPPET_MAX);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

/**
 * Search every chat on the device by message text (PRD FR-7.2): one hit per chat
 * (its newest matching message), newest chat first. Reported messages are hidden
 * in the chat, so they are never shown here either.
 */
export function searchConversations(all: ConversationMap, query: string, limit = 50): SearchHit[] {
  const needle = fold(oneLine(query));
  if (!needle) return [];
  const hits: SearchHit[] = [];
  for (const c of Object.values(all)) {
    if (!hasUserTurn(c)) continue;
    for (let i = c.messages.length - 1; i >= 0; i--) {
      const m = c.messages[i]!;
      if (m.reported) continue;
      const flat = oneLine(m.text);
      // Folding rarely changes length (NFKC ligatures); the snippet window absorbs any small shift.
      const at = fold(flat).indexOf(needle);
      if (at < 0) continue;
      hits.push({
        conversationId: c.id,
        characterId: c.characterId,
        messageId: m.id,
        snippet: snippet(flat, at),
        updatedAt: c.updatedAt,
      });
      break;
    }
  }
  return hits.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}
