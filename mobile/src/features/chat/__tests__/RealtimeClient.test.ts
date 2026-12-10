import { parseServerFrame } from '../data/realtime/protocol';
import { ConnectionState, RealtimeClient, SocketLike } from '../data/realtime/RealtimeClient';

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: SocketLike['onopen'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  onmessage: SocketLike['onmessage'] = null;
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; }
  // test helpers
  open() { this.readyState = 1; this.onopen?.({}); }
  drop() { this.readyState = 3; this.onclose?.({}); }
  receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const client = new RealtimeClient({
    url: 'ws://test',
    createSocket: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    heartbeatMs: 1000,
    pongTimeoutMs: 500,
  });
  const states: ConnectionState[] = [];
  client.onStateChange((s) => states.push(s));
  return { client, sockets, states };
}

describe('RealtimeClient', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('queues frames while connecting and flushes on open', () => {
    const { client, sockets } = setup();
    client.connect();
    expect(client.send({ type: 'chat.cancel', request_id: 'r1' })).toBe(true);
    sockets[0]!.open();
    expect(sockets[0]!.sent).toEqual([JSON.stringify({ type: 'chat.cancel', request_id: 'r1' })]);
  });

  it('delivers parsed frames to listeners', () => {
    const { client, sockets } = setup();
    const got: unknown[] = [];
    client.onFrame((f) => got.push(f));
    client.connect();
    sockets[0]!.open();
    sockets[0]!.receive({ type: 'chat.started', request_id: 'r1' });
    sockets[0]!.onmessage?.({ data: 'garbage' });
    expect(got).toEqual([{ type: 'chat.started', request_id: 'r1' }]);
  });

  it('reconnects with backoff after an unexpected close', () => {
    const { client, sockets, states } = setup();
    client.connect();
    sockets[0]!.open();
    sockets[0]!.drop();
    expect(states).toEqual(['connecting', 'open', 'reconnecting']);
    jest.advanceTimersByTime(600);
    expect(sockets).toHaveLength(2);
    sockets[1]!.open();
    expect(client.connectionState).toBe('open');
  });

  it('detects a half-open socket via heartbeat timeout', () => {
    const { client, sockets } = setup();
    client.connect();
    sockets[0]!.open();
    jest.advanceTimersByTime(1000); // ping sent
    expect(sockets[0]!.sent).toContain(JSON.stringify({ type: 'ping' }));
    jest.advanceTimersByTime(500); // no pong
    expect(client.connectionState).toBe('reconnecting');
  });

  it('does not reconnect after disconnect()', () => {
    const { client, sockets } = setup();
    client.connect();
    sockets[0]!.open();
    client.disconnect();
    jest.advanceTimersByTime(30_000);
    expect(sockets).toHaveLength(1);
    expect(client.connectionState).toBe('closed');
  });
});

describe('parseServerFrame', () => {
  it('rejects unknown or invalid frames', () => {
    expect(parseServerFrame('{"type":"evil"}')).toBeNull();
    expect(parseServerFrame('nope')).toBeNull();
    expect(parseServerFrame(42)).toBeNull();
    expect(parseServerFrame('{"type":"pong"}')).toEqual({ type: 'pong' });
  });
});
