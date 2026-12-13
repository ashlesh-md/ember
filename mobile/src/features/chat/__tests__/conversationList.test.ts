import { ChatMessage, Conversation, ConversationMap } from '../domain/Conversation';
import { conversationTitle, latestFor, listConversations, searchConversations } from '../domain/conversationList';

let seq = 0;
const msg = (role: ChatMessage['role'], text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${seq++}`,
  role,
  text,
  createdAt: seq,
  status: 'done',
  ...extra,
});

function convo(
  id: string,
  characterId: string,
  updatedAt: number,
  texts: string[],
  extra: Partial<Conversation> = {},
): Conversation {
  return {
    id,
    characterId,
    updatedAt,
    messages: [msg('assistant', 'Hello there'), ...texts.map((t, i) => msg(i % 2 === 0 ? 'user' : 'assistant', t))],
    ...extra,
  };
}

const map = (...list: Conversation[]): ConversationMap => Object.fromEntries(list.map((c) => [c.id, c]));

describe('conversationTitle', () => {
  it('is the first thing the user said, on one line', () => {
    expect(conversationTitle(convo('a', 'nova', 1, ['  Tell me\nabout   the stars ', 'Sure']))).toBe('Tell me about the stars');
  });

  it('is cut at a word boundary when long', () => {
    const title = conversationTitle(
      convo('a', 'nova', 1, ['I have been thinking a lot about moving to a new city next year']),
      30,
    );
    expect(title).toBe('I have been thinking a lot…');
    expect(title!.length).toBeLessThanOrEqual(30);
  });

  it('is undefined for a chat with only the greeting', () => {
    expect(conversationTitle(convo('a', 'nova', 1, []))).toBeUndefined();
  });
});

describe('listConversations', () => {
  const all = map(
    convo('old', 'nova', 1, ['first']),
    convo('new', 'nova', 5, ['latest']),
    convo('pinned', 'nova', 2, ['keep this'], { pinned: true }),
    convo('empty', 'nova', 9, []),
    convo('other', 'kabir', 7, ['namaste']),
  );

  it('lists chats with something said, pinned first, then newest', () => {
    expect(listConversations(all).map((c) => c.id)).toEqual(['pinned', 'other', 'new', 'old']);
  });

  it('can be limited to one character', () => {
    expect(listConversations(all, 'nova').map((c) => c.id)).toEqual(['pinned', 'new', 'old']);
  });
});

describe('latestFor', () => {
  it('is the most recently active chat with that character, empty or not', () => {
    const all = map(convo('a', 'nova', 1, ['x']), convo('b', 'nova', 3, []), convo('c', 'kabir', 9, ['y']));
    expect(latestFor(all, 'nova')?.id).toBe('b');
    expect(latestFor(all, 'luna')).toBeUndefined();
  });
});

describe('searchConversations', () => {
  const all = map(
    convo('a', 'nova', 1, ['I love the ocean at night', 'The OCEAN is calm']),
    convo('b', 'kabir', 4, ['Let us talk about mountains', 'मुझे समुद्र पसंद है']),
    convo('c', 'nova', 2, ['Nothing here']),
    convo('hidden', 'nova', 3, ['secret ocean'], {}),
  );
  // A reported reply is hidden in the chat, so search must not surface it either.
  const withReported = map(...Object.values(all), {
    ...convo('r', 'luna', 8, ['hi', 'ocean reply']),
    messages: [msg('assistant', 'Hi'), msg('user', 'hi'), msg('assistant', 'ocean reply', { reported: true })],
  });

  it('finds chats by message text, case-insensitively, newest chat first, one hit per chat', () => {
    const hits = searchConversations(all, 'Ocean');
    expect(hits.map((h) => h.conversationId)).toEqual(['hidden', 'a']);
    // The hit is the newest matching message in the chat.
    expect(hits[1]).toMatchObject({ characterId: 'nova', snippet: 'The OCEAN is calm' });
  });

  it('matches Hindi text', () => {
    expect(searchConversations(all, 'समुद्र').map((h) => h.conversationId)).toEqual(['b']);
  });

  it('skips reported messages and empty queries', () => {
    expect(searchConversations(withReported, 'ocean reply')).toEqual([]);
    expect(searchConversations(all, '   ')).toEqual([]);
  });

  it('trims long messages to a snippet around the match', () => {
    const long = 'word '.repeat(40) + 'needle' + ' tail'.repeat(40);
    const [hit] = searchConversations(map(convo('l', 'nova', 1, [long])), 'needle');
    expect(hit!.snippet.startsWith('…')).toBe(true);
    expect(hit!.snippet).toContain('needle');
    expect(hit!.snippet.length).toBeLessThanOrEqual(122);
  });
});
