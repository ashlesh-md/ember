import { fixedClock, sequentialIds } from '@/shared/testing/fakes';

import { breakReminderDue, BREAK_AFTER_MS, BREAK_GAP_MS, reportExcerpt } from '../domain/conversationRules';
import { Conversation } from '../domain/Conversation';
import { createChatModule } from '../module';

import { extraDeps, FakeChatGateway, InMemoryConversationRepository } from './support/fakes';

/** Release 1 message actions and safety, through the chat module's composition root. */
function setup(options = { romance: false, country: 'IN', deviceId: 'device-test-1' }) {
  const gateway = new FakeChatGateway();
  const extra = extraDeps(options);
  const chat = createChatModule({
    ...extra,
    gateway,
    conversations: new InMemoryConversationRepository({}),
    ids: sequentialIds(),
    clock: fixedClock(),
  });
  const { useCases, store } = chat;
  useCases.syncReplyStream.start();
  const chatId = useCases.openConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
  const convo = () => store.getState().conversations[chatId]!;
  const last = () => convo().messages[convo().messages.length - 1]!;
  const exchange = (text: string, reply: string[]) => {
    useCases.sendMessage.execute(chatId, text);
    gateway.streamReply(reply);
  };
  return { gateway, useCases, chatId, convo, last, exchange, ...extra };
}

describe('reply options', () => {
  it('every request carries the romance setting, country and device id', () => {
    const { gateway, useCases, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'hi');
    expect(gateway.lastRequest.options).toEqual({ romance: false, country: 'IN', deviceId: 'device-test-1' });
  });
});

describe('regenerate', () => {
  it('keeps the old reply as a version, streams a new one, and lets the user switch', () => {
    const { gateway, useCases, last, analytics, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'Tell me a joke');
    gateway.streamReply(['First']);
    const id = last().id;

    expect(useCases.regenerateReply.execute(chatId, id)).toBe(true);
    expect(last()).toMatchObject({ id, status: 'pending', text: '', versions: ['First'] });
    // The model must not see the reply it is replacing.
    expect(gateway.lastRequest.history[gateway.lastRequest.history.length - 1]).toEqual({
      role: 'user',
      content: 'Tell me a joke',
    });

    gateway.streamReply(['Second']);
    expect(last()).toMatchObject({ text: 'Second', versions: ['First', 'Second'], selectedVersion: 1 });

    useCases.regenerateReply.select(chatId, id, 0);
    expect(last()).toMatchObject({ text: 'First', selectedVersion: 0 });
    expect(analytics.events.map((e) => e.name)).toContain('reply_regenerated');
  });

  it('keeps at most three versions', () => {
    const { gateway, useCases, last, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'go');
    gateway.streamReply(['v1']);
    for (const v of ['v2', 'v3', 'v4']) {
      useCases.regenerateReply.execute(chatId, last().id);
      gateway.streamReply([v]);
    }
    expect(last().versions).toEqual(['v2', 'v3', 'v4']);
  });

  it('is refused for the greeting, an older reply, or while streaming', () => {
    const { gateway, useCases, convo, last, chatId } = setup();
    expect(useCases.regenerateReply.execute(chatId, last().id)).toBe(false); // greeting only
    useCases.sendMessage.execute(chatId, 'one');
    gateway.streamReply(['a']);
    const older = last().id;
    useCases.sendMessage.execute(chatId, 'two');
    expect(useCases.regenerateReply.execute(chatId, last().id)).toBe(false); // in flight
    gateway.streamReply(['b']);
    expect(useCases.regenerateReply.execute(chatId, older)).toBe(false);
    expect(convo().messages).toHaveLength(5);
  });
});

describe('edit last message', () => {
  it('replaces the message and the reply after it, then asks again', () => {
    const { gateway, useCases, convo, last, exchange, analytics, chatId } = setup();
    exchange('I like cats', ['Cats are great']);
    const userId = convo().messages[1]!.id;

    expect(useCases.editLastMessage.execute(chatId, userId, '  I like dogs ')).toBe('sent');
    expect(convo().messages.map((m) => m.text)).toEqual(['Hello traveller', 'I like dogs', '']);
    expect(gateway.lastRequest.history.at(-1)).toEqual({ role: 'user', content: 'I like dogs' });
    gateway.streamReply(['Dogs too']);
    expect(last().text).toBe('Dogs too');
    expect(analytics.events.map((e) => e.name)).toContain('message_edited');
  });

  it('refuses empty text and messages that are not the latest', () => {
    const { useCases, convo, exchange, chatId } = setup();
    exchange('one', ['a']);
    const first = convo().messages[1]!.id;
    exchange('two', ['b']);
    expect(useCases.editLastMessage.execute(chatId, first, 'changed')).toBe('not_allowed');
    expect(useCases.editLastMessage.execute(chatId, convo().messages[3]!.id, '   ')).toBe('empty');
  });
});

describe('rating', () => {
  it('saves the rating, sends it, and changing it replaces the old one', async () => {
    const { useCases, last, exchange, feedback, analytics, chatId } = setup();
    exchange('hi', ['hello']);
    useCases.rateReply.execute(chatId, last().id, 1);
    useCases.rateReply.execute(chatId, last().id, -1, ['too_long']);
    await Promise.resolve();
    expect(last().rating).toBe(-1);
    expect(feedback.ratings.map((r) => r.value)).toEqual([1, -1]);
    expect(feedback.ratings[1]!.reasons).toEqual(['too_long']);
    expect(analytics.events.filter((e) => e.name === 'reply_rated')).toHaveLength(2);
  });

  it('a failed send keeps the local rating', async () => {
    const { useCases, last, exchange, feedback, chatId } = setup();
    exchange('hi', ['hello']);
    feedback.fail = true;
    useCases.rateReply.execute(chatId, last().id, 1);
    await Promise.resolve();
    expect(last().rating).toBe(1);
  });
});

describe('report', () => {
  it('hides, can be undone, and only sends while still hidden', async () => {
    const { useCases, last, exchange, feedback, chatId } = setup();
    exchange('hi', ['something bad']);
    const id = last().id;

    useCases.reportMessage.hide(chatId, id);
    expect(last().reported).toBe(true);
    useCases.reportMessage.undo(chatId, id);
    expect(last().reported).toBe(false);
    expect(await useCases.reportMessage.submit(chatId, id, 'harmful')).toBe(false);
    expect(feedback.reports).toHaveLength(0);

    useCases.reportMessage.hide(chatId, id);
    expect(await useCases.reportMessage.submit(chatId, id, 'harmful', 'not ok')).toBe(true);
    expect(feedback.reports[0]).toMatchObject({
      messageId: id,
      reason: 'harmful',
      note: 'not ok',
      excerpt: [
        { role: 'assistant', content: 'Hello traveller' },
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'something bad' },
      ],
    });
  });

  it('reports a failure to send, and an unknown message', async () => {
    const { useCases, last, exchange, feedback, chatId } = setup();
    exchange('hi', ['x']);
    useCases.reportMessage.hide(chatId, last().id);
    feedback.fail = true;
    expect(await useCases.reportMessage.submit(chatId, last().id, 'other')).toBe(false);
    expect(await useCases.reportMessage.submit(chatId, 'nope', 'other')).toBe(false);
  });

  it('a reported reply cannot be regenerated', () => {
    const { useCases, last, exchange, chatId } = setup();
    exchange('hi', ['x']);
    useCases.reportMessage.hide(chatId, last().id);
    expect(useCases.regenerateReply.execute(chatId, last().id)).toBe(false);
  });
});

describe('safety events', () => {
  it('a crisis frame puts helplines on the reply, tracks it, and can be acknowledged', () => {
    const { gateway, useCases, last, analytics, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'i want to die');
    const { requestId } = gateway.lastRequest;
    gateway.emit({ kind: 'crisis', requestId, helplines: [{ name: 'Tele-MANAS', phone: '14416' }] });
    gateway.streamReply(['I am here with you.']);

    expect(last().safety).toEqual({ kind: 'crisis', helplines: [{ name: 'Tele-MANAS', phone: '14416' }] });
    expect(analytics.events).toContainEqual({ name: 'safety_crisis_card_shown', characterId: 'nova' });
    useCases.acknowledgeSafety.execute(chatId, last().id);
    expect(last().safety?.acknowledged).toBe(true);
  });

  it('a blocked reply loses its text and is not retryable', () => {
    const { gateway, useCases, last, analytics, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'hi');
    const { requestId } = gateway.lastRequest;
    gateway.emit({ kind: 'started', requestId });
    gateway.emit({ kind: 'delta', requestId, seq: 0, text: 'partial' });
    gateway.emit({ kind: 'failed', requestId, code: 'blocked_output', message: 'This reply was removed.', retryable: false });
    expect(last()).toMatchObject({ status: 'error', text: '', error: { code: 'blocked_output', retryable: false } });
    expect(analytics.events).toContainEqual({ name: 'reply_failed', characterId: 'nova', code: 'blocked_output' });
  });
});

describe('break reminder rule', () => {
  const at = (times: number[]): Conversation => ({
    id: 'c',
    characterId: 'nova',
    updatedAt: 0,
    messages: times.map((t, i) => ({ id: `m${i}`, role: 'user', text: 'x', createdAt: t, status: 'done' })),
  });
  const step = BREAK_GAP_MS - 1000;

  it('is due after an hour of chat with no long gaps', () => {
    const times = Array.from({ length: 8 }, (_, i) => i * step); // ~63 minutes
    expect(breakReminderDue(at(times), times.at(-1)!)).toBe(0);
  });

  it('is not due for a short session, after a long pause, or with no messages', () => {
    expect(breakReminderDue(at([0, step]), step)).toBeNull();
    expect(breakReminderDue(at([0, BREAK_AFTER_MS]), BREAK_AFTER_MS + BREAK_GAP_MS + 1)).toBeNull();
    expect(breakReminderDue(undefined, 0)).toBeNull();
  });

  it('a long gap starts a new run', () => {
    const times = [0, BREAK_GAP_MS * 2, BREAK_GAP_MS * 2 + step];
    expect(breakReminderDue(at(times), times.at(-1)!)).toBeNull();
  });
});

describe('report excerpt', () => {
  it('is empty for an unknown message and capped at five', () => {
    const convo: Conversation = {
      id: 'c',
      characterId: 'nova',
      updatedAt: 0,
      messages: Array.from({ length: 8 }, (_, i) => ({
        id: `m${i}`,
        role: 'user' as const,
        text: `t${i}`,
        createdAt: i,
        status: 'done' as const,
      })),
    };
    expect(reportExcerpt(convo, 'none')).toEqual([]);
    expect(reportExcerpt(convo, 'm7').map((t) => t.content)).toEqual(['t3', 't4', 't5', 't6', 't7']);
  });
});
