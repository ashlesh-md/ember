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
  const convo = () => chatStore.getState().conversations.nova;
  const last = () => convo()!.messages[convo()!.messages.length - 1]!;
  useCases.syncReplyStream.start();
  useCases.startConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
  return { gateway, repository, useCases, chatStore, convo, last };
}

describe('chat use cases', () => {
  it('sends with history, streams the reply, and persists', () => {
    const { gateway, repository, useCases, last } = setup();

    expect(useCases.sendMessage.execute('nova', '  Hi Nova  ')).toBe('sent');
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
    expect(repository.saved.nova?.messages).toHaveLength(3);
  });

  it('rejects empty messages and a second message while replying', () => {
    const { useCases } = setup();
    expect(useCases.sendMessage.execute('nova', '   ')).toBe('empty');
    expect(useCases.sendMessage.execute('nova', 'one')).toBe('sent');
    expect(useCases.sendMessage.execute('nova', 'two')).toBe('busy');
  });

  it('cancels: tells the server, marks the reply, and ignores late events', () => {
    const { gateway, useCases, last } = setup();
    useCases.sendMessage.execute('nova', 'Tell me a story');
    const { requestId } = gateway.lastRequest;

    useCases.cancelReply.execute('nova');
    expect(gateway.cancelled).toEqual([requestId]);
    expect(last().status).toBe('cancelled');

    gateway.emit({ kind: 'delta', requestId, seq: 0, text: 'late' });
    expect(last().text).toBe('');
  });

  it('turns a dropped connection into a retryable error, then retries', () => {
    const { gateway, useCases, chatStore, last } = setup();
    useCases.sendMessage.execute('nova', 'Hello?');
    gateway.setState('reconnecting');

    expect(chatStore.getState().connection).toBe('reconnecting');
    expect(last()).toMatchObject({ status: 'error', error: { message: 'Connection lost.', retryable: true } });

    expect(useCases.retryReply.execute('nova', last().id)).toBe(true);
    expect(gateway.requests).toHaveLength(2);
    gateway.streamReply(['Back!']);
    expect(last()).toMatchObject({ status: 'done', text: 'Back!' });
  });

  it('shows an offline error when the gateway cannot accept the request', () => {
    const { gateway, useCases, last } = setup();
    gateway.accept = false;
    useCases.sendMessage.execute('nova', 'hi');
    expect(last()).toMatchObject({ status: 'error', error: { message: "You're offline." } });
  });

  it('clear wipes history and greets again', () => {
    const { useCases, convo } = setup();
    useCases.sendMessage.execute('nova', 'hi');
    useCases.clearConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
    expect(convo()!.messages.map((m) => m.text)).toEqual(['Hello traveller']);
  });

  it('restores saved chats and fails replies that were interrupted', async () => {
    const saved = {
      sage: {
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
    expect(state.conversations.nova).toBeDefined(); // created before hydration is kept
  });
});

describe('greeting language (FR-12.1)', () => {
  it('re-greets an untouched chat in the new language, but leaves a started one alone', () => {
    const { useCases, convo } = setup();
    const first = convo()!;
    useCases.startConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
    expect(convo()).toBe(first); // same greeting: nothing written

    useCases.startConversation.execute({ id: 'nova', greeting: 'नमस्ते मुसाफ़िर' });
    expect(convo()!.messages).toEqual([{ ...first.messages[0], text: 'नमस्ते मुसाफ़िर' }]);

    useCases.sendMessage.execute('nova', 'Hi');
    const started = convo();
    useCases.startConversation.execute({ id: 'nova', greeting: 'Hello traveller' });
    expect(convo()).toBe(started);
  });
});
