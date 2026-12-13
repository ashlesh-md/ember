import { fixedClock, sequentialIds } from '@/shared/testing/fakes';
import { Clock } from '@/shared/domain/ports';

import { createChatModule } from '../module';

import { extraDeps, FakeChatGateway, InMemoryConversationRepository } from './support/fakes';

/** PRD F7: several chats per character, opened, started, pinned and deleted through the module. */
function setup(clock: Clock = fixedClock()) {
  const gateway = new FakeChatGateway();
  const extra = extraDeps();
  const chat = createChatModule({
    ...extra,
    gateway,
    conversations: new InMemoryConversationRepository({}),
    ids: sequentialIds(),
    clock,
  });
  chat.useCases.syncReplyStream.start();
  const nova = { id: 'nova', greeting: 'Hello traveller' };
  const get = (id: string) => chat.store.getState().conversations[id];
  const say = (id: string, text: string) => {
    chat.useCases.sendMessage.execute(id, text);
    gateway.streamReply(['ok']);
  };
  return { chat, gateway, nova, get, say, ...extra };
}

/** A clock the test moves forward, so "most recent" is well defined. */
function steppingClock() {
  let t = 1_000;
  return { now: () => (t += 10) };
}

describe('opening a character', () => {
  it('creates the first chat, then reopens it', () => {
    const { chat, nova, get } = setup();
    const id = chat.useCases.openConversation.execute(nova);
    expect(get(id)).toMatchObject({ id, characterId: 'nova', messages: [{ text: 'Hello traveller' }] });
    expect(chat.useCases.openConversation.execute(nova)).toBe(id);
    expect(Object.keys(chat.store.getState().conversations)).toEqual([id]);
  });

  it('opens the chat asked for, else the most recent one', () => {
    const { chat, nova, say } = setup(steppingClock());
    const first = chat.useCases.openConversation.execute(nova);
    say(first, 'one');
    const second = chat.useCases.newConversation.execute(nova);
    say(second, 'two');

    expect(chat.useCases.openConversation.execute(nova, first)).toBe(first);
    expect(chat.useCases.openConversation.execute(nova)).toBe(second);
    // A deleted chat, or another character's, falls back to the latest.
    expect(chat.useCases.openConversation.execute(nova, 'gone')).toBe(second);
    const kabir = chat.useCases.openConversation.execute({ id: 'kabir', greeting: 'Namaste' });
    expect(chat.useCases.openConversation.execute(nova, kabir)).toBe(second);
  });
});

describe('new chat (FR-7.1)', () => {
  it('starts a fresh chat and keeps the old one', () => {
    const { chat, nova, get, say, analytics } = setup(steppingClock());
    const old = chat.useCases.openConversation.execute(nova);
    say(old, 'remember this');

    const fresh = chat.useCases.newConversation.execute(nova);
    expect(fresh).not.toBe(old);
    expect(get(fresh)!.messages.map((m) => m.text)).toEqual(['Hello traveller']);
    expect(get(old)!.messages.map((m) => m.text)).toEqual(['Hello traveller', 'remember this', 'ok']);
    expect(analytics.events).toContainEqual({ name: 'conversation_created', characterId: 'nova' });
  });

  it('reuses the latest chat while it is still untouched', () => {
    const { chat, nova } = setup();
    const id = chat.useCases.openConversation.execute(nova);
    expect(chat.useCases.newConversation.execute(nova)).toBe(id);
    expect(chat.useCases.newConversation.execute(nova)).toBe(id);
  });

  it('replies in each chat see only that chat', () => {
    const { chat, gateway, nova, say } = setup(steppingClock());
    const first = chat.useCases.openConversation.execute(nova);
    say(first, 'about the sea');
    const second = chat.useCases.newConversation.execute(nova);
    chat.useCases.sendMessage.execute(second, 'about the hills');
    expect(gateway.lastRequest).toMatchObject({
      characterId: 'nova',
      history: [
        { role: 'assistant', content: 'Hello traveller' },
        { role: 'user', content: 'about the hills' },
      ],
    });
  });
});

describe('pin and delete (FR-7.3)', () => {
  it('pins and unpins without counting as activity', () => {
    const { chat, nova, get, analytics } = setup();
    const id = chat.useCases.openConversation.execute(nova);
    const before = get(id)!.updatedAt;
    chat.useCases.pinConversation.execute(id, true);
    expect(get(id)).toMatchObject({ pinned: true, updatedAt: before });
    chat.useCases.pinConversation.execute(id, true); // no change, no event
    chat.useCases.pinConversation.execute(id, false);
    expect(get(id)!.pinned).toBeUndefined();
    expect(analytics.events.filter((e) => e.name === 'conversation_pinned')).toEqual([
      { name: 'conversation_pinned', characterId: 'nova', pinned: true },
      { name: 'conversation_pinned', characterId: 'nova', pinned: false },
    ]);
  });

  it('deletes a chat and reports it, leaving the others', () => {
    const { chat, nova, get, say, analytics } = setup(steppingClock());
    const keep = chat.useCases.openConversation.execute(nova);
    say(keep, 'keep');
    const drop = chat.useCases.newConversation.execute(nova);
    chat.useCases.deleteConversation.execute(drop);
    chat.useCases.deleteConversation.execute(drop); // already gone: nothing happens
    expect(get(drop)).toBeUndefined();
    expect(get(keep)).toBeDefined();
    expect(analytics.events.filter((e) => e.name === 'conversation_deleted')).toHaveLength(1);
  });
});
