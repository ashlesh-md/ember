import { ConnectionState, ReplyEvent } from '../domain/ReplyEvent';
import { RealtimeClient, SocketLike } from '../data/realtime/RealtimeClient';
import { WebSocketChatGateway } from '../data/realtime/WebSocketChatGateway';

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: SocketLike['onopen'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  onmessage: SocketLike['onmessage'] = null;
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

function setup() {
  const socket = new FakeSocket();
  const gateway = new WebSocketChatGateway(new RealtimeClient({ url: 'ws://t', createSocket: () => socket }));
  const events: ReplyEvent[] = [];
  const states: ConnectionState[] = [];
  gateway.onEvent((e) => events.push(e));
  gateway.onConnectionChange((s) => states.push(s));
  return { socket, gateway, events, states };
}

const request = {
  requestId: 'r1',
  characterId: 'nova',
  history: [{ role: 'user' as const, content: 'hi' }],
  options: { romance: false, language: 'hi', country: 'IN', deviceId: 'device-1' },
};

describe('WebSocketChatGateway', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('sends a reply request in the wire format', () => {
    const { socket, gateway } = setup();
    gateway.connect();
    socket.open();
    expect(gateway.requestReply(request)).toBe(true);
    expect(socket.sent).toEqual([
      {
        type: 'chat.send',
        request_id: 'r1',
        character_id: 'nova',
        messages: [{ role: 'user', content: 'hi' }],
        romance: false,
        lang: 'hi',
        country: 'IN',
        device_id: 'device-1',
      },
    ]);
  });

  it('cancelling before the request left the device sends neither the request nor a stray generation', () => {
    const { socket, gateway } = setup();
    gateway.connect(); // still connecting: the request is queued
    gateway.requestReply(request);
    gateway.cancelReply('r1');
    socket.open();
    expect(socket.sent).toEqual([{ type: 'chat.cancel', request_id: 'r1' }]);
  });

  it('turns frames into domain events, and ignores pongs, junk and errors without a request', () => {
    const { socket, gateway, events } = setup();
    gateway.connect();
    socket.open();
    socket.receive({ type: 'chat.started', request_id: 'r1' });
    socket.receive({ type: 'pong' });
    socket.receive({ type: 'chat.delta', request_id: 'r1', seq: 'x', text: 'bad' });
    socket.receive({ type: 'chat.error', code: 'bad_frame', message: 'x', retryable: false });
    socket.receive({ type: 'chat.error', request_id: 'r1', code: 'rate_limited', message: 'slow', retryable: true });
    expect(events).toEqual([
      { kind: 'started', requestId: 'r1' },
      { kind: 'failed', requestId: 'r1', code: 'rate_limited', message: 'slow', retryable: true },
    ]);
  });

  it('reports connection changes and stops on disconnect', () => {
    const { socket, gateway, states } = setup();
    gateway.connect();
    socket.open();
    gateway.disconnect();
    expect(states).toEqual(['connecting', 'open', 'closed']);
  });
});
