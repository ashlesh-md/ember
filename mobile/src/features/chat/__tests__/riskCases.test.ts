import { StorageKeys } from '@/shared/data/KeyValueStorage';
import { fixedClock, InMemoryKeyValueStorage, sequentialIds } from '@/shared/testing/fakes';

import { ChatMessage, Conversation } from '../domain/Conversation';
import { ConversationRepositoryImpl } from '../data/ConversationRepositoryImpl';
import { parseServerFrame } from '../data/realtime/protocol';
import { RealtimeClient, SocketLike } from '../data/realtime/RealtimeClient';
import { capForStorage, MAX_STORED_MESSAGES, sanitiseStoredConversations } from '../data/storedConversations';
import { createChatModule } from '../module';

import { FakeChatGateway, InMemoryConversationRepository, extraDeps } from './support/fakes';

/**
 * Failure modes from the outside world: a misbehaving server, a flaky
 * network, corrupt or oversized storage, and users doing things mid-stream.
 */

describe('server frames are untrusted input', () => {
  const frame = (f: object) => parseServerFrame(JSON.stringify(f));

  it('accepts well-formed frames', () => {
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: 0, text: 'Hi' })).not.toBeNull();
    expect(frame({ type: 'chat.completed', request_id: 'r1', stop_reason: null, output_tokens: 3 })).not.toBeNull();
    expect(frame({ type: 'chat.error', code: 'bad_frame', message: 'x', retryable: false })).not.toBeNull();
  });

  it('drops frames with missing or mistyped fields', () => {
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: 0 })).toBeNull(); // no text
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: '0', text: 'x' })).toBeNull();
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: -1, text: 'x' })).toBeNull();
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: 1.5, text: 'x' })).toBeNull();
    expect(frame({ type: 'chat.delta', request_id: '', seq: 0, text: 'x' })).toBeNull();
    expect(frame({ type: 'chat.delta', request_id: 'r1', seq: 0, text: 'x'.repeat(20_001) })).toBeNull();
    expect(frame({ type: 'chat.started' })).toBeNull();
    expect(frame({ type: 'chat.error', request_id: 'r1', code: 'x', message: 'x' })).toBeNull(); // no retryable
  });

  it('is not fooled by prototype keys, arrays or primitives', () => {
    for (const type of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(frame({ type })).toBeNull();
    }
    expect(parseServerFrame('[{"type":"pong"}]')).toBeNull();
    expect(parseServerFrame('null')).toBeNull();
    expect(parseServerFrame('"pong"')).toBeNull();
  });
});

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: SocketLike['onopen'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  onmessage: SocketLike['onmessage'] = null;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
}

describe('RealtimeClient under network failure', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('backs off and retries when the socket cannot even be created', () => {
    let calls = 0;
    const sockets: FakeSocket[] = [];
    const client = new RealtimeClient({
      url: 'ws://test',
      createSocket: () => {
        calls += 1;
        if (calls === 1) throw new Error('bad url');
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    });
    expect(() => client.connect()).not.toThrow();
    expect(client.connectionState).toBe('reconnecting');
    jest.advanceTimersByTime(60_000);
    sockets[0]!.open();
    expect(client.connectionState).toBe('open');
  });

  it('drops queued messages on disconnect, so they are not sent after the app returns', () => {
    const sockets: FakeSocket[] = [];
    const client = new RealtimeClient({
      url: 'ws://test',
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    });
    client.connect();
    client.send({ type: 'chat.send', request_id: 'r1', character_id: 'nova', messages: [] });
    client.disconnect();
    client.connect();
    sockets[1]!.open();
    expect(sockets[1]!.sent).toEqual([]);
  });

  it('refuses new messages once the outbox is full instead of growing forever', () => {
    const client = new RealtimeClient({ url: 'ws://test', createSocket: () => new FakeSocket(), maxOutbox: 2 });
    client.connect();
    const send = (id: string) => client.send({ type: 'chat.cancel', request_id: id });
    expect([send('a'), send('b'), send('c')]).toEqual([true, true, false]);
  });
});

const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  role: 'assistant',
  text: 'Hello',
  createdAt: 1,
  status: 'done',
  ...overrides,
});

describe('saved conversations are untrusted input', () => {
  it('keeps valid conversations and messages, drops the rest', () => {
    const result = sanitiseStoredConversations({
      nova: {
        characterId: 'nova',
        updatedAt: 5,
        messages: [message(), { id: 'bad' }, null, message({ id: 'm2', role: 'user' })],
      },
      sage: { messages: 'not an array' },
      rex: { messages: [] },
      luna: 'garbage',
    });
    expect(Object.keys(result)).toEqual(['nova']);
    expect(result.nova!.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('survives any top-level shape', () => {
    for (const raw of [null, undefined, 42, 'x', [], [message()]]) {
      expect(sanitiseStoredConversations(raw)).toEqual({});
    }
  });

  it('repairs optional fields and unknown statuses', () => {
    const result = sanitiseStoredConversations({
      nova: {
        messages: [
          message({ status: 'error', error: { message: 'x' } as never }),
          { ...message({ id: 'm2' }), status: 'exploded' },
        ],
      },
    });
    expect(result.nova!.messages).toHaveLength(1);
    expect(result.nova!.messages[0]!.error).toEqual({ message: 'x', retryable: true });
    expect(result.nova!.updatedAt).toBe(1);
  });

  it('a storage failure at launch still lets the app start, with no history', async () => {
    const chat = createChatModule({
      ...extraDeps(),
      gateway: new FakeChatGateway(),
      conversations: {
        loadAll: () => Promise.reject(new Error('disk on fire')),
        saveAll: () => undefined,
        flush: () => Promise.resolve(),
      },
      ids: sequentialIds(),
      clock: fixedClock(),
    });
    await expect(chat.useCases.restoreConversations.execute()).resolves.toBeUndefined();
    expect(chat.store.getState()).toMatchObject({ hydrated: true, conversations: {} });
  });

  it('a corrupt store loads as empty instead of crashing startup', async () => {
    const storage = new InMemoryKeyValueStorage();
    await storage.setJson(StorageKeys.legacyConversations, { nova: { messages: 7 } });
    expect(await new ConversationRepositoryImpl(storage).loadAll()).toEqual({});
  });
});

describe('storage stays bounded', () => {
  const long = (n: number): Conversation => ({
    id: 'nova',
    characterId: 'nova',
    updatedAt: n,
    messages: Array.from({ length: n }, (_, i) => message({ id: `m${i}`, createdAt: i })),
  });

  it('keeps only the newest messages per conversation on save', async () => {
    const storage = new InMemoryKeyValueStorage();
    const repo = new ConversationRepositoryImpl(storage, 0);
    repo.saveAll({ nova: long(MAX_STORED_MESSAGES + 50) });
    await repo.flush();
    const saved = (await repo.loadAll()).nova!;
    expect(saved.messages).toHaveLength(MAX_STORED_MESSAGES);
    expect(saved.messages[0]!.id).toBe('m50');
  });

  it('returns the same object when nothing needs trimming', () => {
    const map = { nova: long(3) };
    expect(capForStorage(map)).toBe(map);
  });
});

describe('users doing things mid-stream', () => {
  function setup() {
    const gateway = new FakeChatGateway();
    const chat = createChatModule({
      ...extraDeps(),
      gateway,
      conversations: new InMemoryConversationRepository({}),
      ids: sequentialIds(),
      clock: fixedClock(),
    });
    chat.useCases.syncReplyStream.start();
    const open = (id: string) => chat.useCases.openConversation.execute({ id, greeting: `Hi from ${id}` });
    const chats = { nova: open('nova'), sage: open('sage') };
    const last = (name: keyof typeof chats) => {
      const messages = chat.store.getState().conversations[chats[name]]!.messages;
      return messages[messages.length - 1]!;
    };
    return { gateway, chat, chats, last };
  }

  it('routes two chats streaming at once to the right conversation', () => {
    const { gateway, chat, chats, last } = setup();
    chat.useCases.sendMessage.execute(chats.nova, 'one');
    chat.useCases.sendMessage.execute(chats.sage, 'two');
    const [novaReq, sageReq] = gateway.requests.map((r) => r.requestId);
    gateway.emit({ kind: 'delta', requestId: sageReq!, seq: 0, text: 'sage says' });
    gateway.emit({ kind: 'delta', requestId: novaReq!, seq: 0, text: 'nova says' });
    expect(last('nova').text).toBe('nova says');
    expect(last('sage').text).toBe('sage says');
  });

  it('deleting a chat mid-reply stops the reply and ignores the rest of it', () => {
    const { gateway, chat, chats } = setup();
    chat.useCases.sendMessage.execute(chats.nova, 'hello');
    const requestId = gateway.requests[0]!.requestId;
    chat.useCases.deleteConversation.execute(chats.nova);
    gateway.emit({ kind: 'delta', requestId, seq: 0, text: 'ghost' });
    gateway.emit({ kind: 'completed', requestId, stopReason: 'end_turn' });
    expect(chat.store.getState().conversations[chats.nova]).toBeUndefined();
    expect(gateway.cancelled).toEqual([requestId]);
  });

  it('backgrounding the app mid-reply leaves a retryable error, not a frozen bubble', () => {
    const { gateway, chat, chats, last } = setup();
    chat.useCases.sendMessage.execute(chats.nova, 'hello');
    gateway.emit({ kind: 'delta', requestId: gateway.requests[0]!.requestId, seq: 0, text: 'half a' });
    chat.useCases.syncReplyStream.stop();
    expect(last('nova')).toMatchObject({ status: 'error', text: 'half a', error: { retryable: true } });

    chat.useCases.syncReplyStream.start();
    expect(chat.useCases.retryReply.execute(chats.nova, last('nova').id)).toBe(true);
    expect(last('nova')).toMatchObject({ status: 'pending', text: '' });
  });

  it('a retry cannot be fired twice for the same failure', () => {
    const { gateway, chat, chats, last } = setup();
    chat.useCases.sendMessage.execute(chats.nova, 'hello');
    gateway.emit({ kind: 'failed', requestId: gateway.requests[0]!.requestId, code: 'x', message: 'x', retryable: true });
    const id = last('nova').id;
    expect(chat.useCases.retryReply.execute(chats.nova, id)).toBe(true);
    expect(chat.useCases.retryReply.execute(chats.nova, id)).toBe(false);
    expect(gateway.requests).toHaveLength(2);
  });

  it('a message to a chat that was never opened is rejected', () => {
    const { chat } = setup();
    expect(chat.useCases.sendMessage.execute('ghost', 'hello')).toBe('no_conversation');
  });
});
