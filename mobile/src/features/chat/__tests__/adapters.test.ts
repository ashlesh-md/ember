import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { InMemoryKeyValueStorage } from '@/shared/testing/fakes';

import { ConversationRepositoryImpl } from '../data/ConversationRepositoryImpl';
import { toReplyEvent } from '../data/realtime/WebSocketChatGateway';

describe('toReplyEvent (wire -> domain)', () => {
  it('maps frames and normalises unknown stop reasons', () => {
    expect(toReplyEvent({ type: 'chat.delta', request_id: 'r', seq: 2, text: 'x' })).toEqual({
      kind: 'delta',
      requestId: 'r',
      seq: 2,
      text: 'x',
    });
    expect(toReplyEvent({ type: 'chat.completed', request_id: 'r', stop_reason: 'weird', output_tokens: 1 })).toEqual({
      kind: 'completed',
      requestId: 'r',
      stopReason: 'other',
    });
    expect(toReplyEvent({ type: 'pong' })).toBeNull();
    expect(toReplyEvent({ type: 'chat.error', code: 'bad_frame', message: 'x', retryable: false })).toBeNull();
  });
});

const greeting = { id: 'm1', role: 'assistant' as const, text: 'Hi', createdAt: 0, status: 'done' as const };

describe('ConversationRepositoryImpl', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('debounces writes and flushes the latest snapshot', async () => {
    const storage = new InMemoryKeyValueStorage();
    const spy = jest.spyOn(storage, 'setJson');
    const repo = new ConversationRepositoryImpl(storage, 500);

    for (let i = 0; i < 25; i++) repo.saveAll({ a: { id: 'a', characterId: 'a', updatedAt: i, messages: [greeting] } });
    expect(spy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(500);
    jest.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // One write of the chat, then the index (a new chat appeared).
    expect(spy.mock.calls.map(([key]) => key)).toEqual([`${StorageKeys.conversationPrefix}a`, StorageKeys.conversationIndex]);
    expect((await repo.loadAll()).a?.updatedAt).toBe(24);
  });
});
