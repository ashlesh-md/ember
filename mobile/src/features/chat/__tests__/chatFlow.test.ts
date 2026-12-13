import { fixedClock, sequentialIds } from '@/shared/testing/fakes';

import { ConversationMap } from '../domain/Conversation';
import { createChatModule } from '../module';

import { FakeChatGateway, InMemoryConversationRepository, extraDeps } from './support/fakes';

/**
 * The chat feature tested through its own composition root, with only the
 * external ports (network + disk) replaced by fakes. Real Zustand store, real rules.
 * No app container, no other features: the module stands on its own.
 */
function setup(saved: ConversationMap = {}) {
  const gateway = new FakeChatGateway();
  const repository = new InMemoryConversationRepository(saved);
  const chat = createChatModule({
    ...extraDeps(),
    gateway,
    conversations: repository,
    ids: sequentialIds(),
    clock: fixedClock(),
  });
  const { useCases, store: chatStore } = chat;
  useCases.syncReplyStream.start();
  const chatId = useCases.openConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
  const convo = () => chatStore.getState().conversations[chatId];
  const last = () => convo()!.messages[convo()!.messages.length - 1]!;
  return { gateway, repository, useCases, chatStore, chatId, convo, last };
}

describe('chat use cases', () => {
  it('sends with history, streams the reply, and persists', () => {
    const { gateway, repository, useCases, last, chatId } = setup();

    expect(useCases.sendMessage.execute(chatId, '  Hi Nova  ')).toBe('sent');
    expect(gateway.lastRequest).toMatchObject({
      characterId: 'nova',
      history: [
        { role: 'assistant', content: 'Hello traveller' },
        { role: 'user', content: 'Hi Nova' },
      ],
    });
    expect(last().status).toBe('pending');

    gateway.streamReply(['Hey', ' there']);
    expect(last()).toMatchObject({ status: 'done', text: 'Hey there' });
    expect(repository.saved[chatId]?.messages).toHaveLength(3);
  });

  it('rejects empty messages and a second message while replying', () => {
    const { useCases, chatId } = setup();
    expect(useCases.sendMessage.execute(chatId, '   ')).toBe('empty');
    expect(useCases.sendMessage.execute(chatId, 'one')).toBe('sent');
    expect(useCases.sendMessage.execute(chatId, 'two')).toBe('busy');
  });

  it('cancels: tells the server, marks the reply, and ignores late events', () => {
    const { gateway, useCases, last, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'Tell me a story');
    const { requestId } = gateway.lastRequest;

    useCases.cancelReply.execute(chatId);
    expect(gateway.cancelled).toEqual([requestId]);
    expect(last().status).toBe('cancelled');

    gateway.emit({ kind: 'delta', requestId, seq: 0, text: 'late' });
    expect(last().text).toBe('');
  });

  it('turns a dropped connection into a retryable error, then retries', () => {
    const { gateway, useCases, chatStore, last, chatId } = setup();
    useCases.sendMessage.execute(chatId, 'Hello?');
    gateway.setState('reconnecting');

    expect(chatStore.getState().connection).toBe('reconnecting');
    expect(last()).toMatchObject({ status: 'error', error: { message: 'Connection lost.', retryable: true } });

    expect(useCases.retryReply.execute(chatId, last().id)).toBe(true);
    expect(gateway.requests).toHaveLength(2);
    gateway.streamReply(['Back!']);
    expect(last()).toMatchObject({ status: 'done', text: 'Back!' });
  });

  it('shows an offline error when the gateway cannot accept the request', () => {
    const { gateway, useCases, last, chatId } = setup();
    gateway.accept = false;
    useCases.sendMessage.execute(chatId, 'hi');
    expect(last()).toMatchObject({ status: 'error', error: { message: "You're offline." } });
  });

  it('restores saved chats and fails replies that were interrupted', async () => {
    const saved = {
      sage: {
        id: 'sage',
        characterId: 'sage',
        updatedAt: 0,
        messages: [
          {
            id: 'x',
            role: 'assistant' as const,
            text: 'half a rep',
            createdAt: 0,
            status: 'streaming' as const,
            requestId: 'old',
          },
        ],
      },
    };
    const { useCases, chatStore } = setup(saved);
    await useCases.restoreConversations.execute();

    const state = chatStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.conversations.sage?.messages[0]).toMatchObject({ status: 'error', error: { retryable: true } });
    expect(Object.values(state.conversations).map((c) => c.characterId)).toContain('nova'); // created before hydration is kept
  });
});

describe('greeting language (FR-12.1)', () => {
  it('re-greets an untouched chat in the new language, but leaves a started one alone', () => {
    const { useCases, convo, chatId } = setup();
    const first = convo()!;
    useCases.openConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
    expect(convo()).toBe(first); // same greeting: nothing written

    useCases.openConversation.execute({ id: 'nova', greeting: 'नमस्ते मुसाफ़िर' });
    expect(convo()!.messages).toEqual([{ ...first.messages[0], text: 'नमस्ते मुसाफ़िर' }]);

    useCases.sendMessage.execute(chatId, 'Hi');
    const started = convo();
    useCases.openConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
    expect(convo()).toBe(started);
  });
});
