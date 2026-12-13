import { Conversation } from '../domain/Conversation';
import {
  activeRequestId,
  addUserTurn,
  applyReplyEvent,
  canRetry,
  cancelReply,
  createConversation,
  failInFlight,
  normaliseUserText,
  prepareRetry,
  toHistory,
} from '../domain/conversationRules';

const base = () =>
  addUserTurn(createConversation('c', 'nova', 'Hello traveller', 'm0', 0), {
    text: 'Hi Nova',
    requestId: 'r1',
    userMessageId: 'm1',
    replyMessageId: 'm2',
    now: 1,
  });
const reply = (c: Conversation) => c.messages[c.messages.length - 1]!;

describe('conversation rules (domain)', () => {
  it('adds a user turn and a pending reply placeholder', () => {
    const c = base();
    expect(c.messages.map((m) => [m.id, m.role, m.status])).toEqual([
      ['m0', 'assistant', 'done'],
      ['m1', 'user', 'done'],
      ['m2', 'assistant', 'pending'],
    ]);
    expect(activeRequestId(c)).toBe('r1');
  });

  it('streams deltas in order and completes', () => {
    let c = base();
    c = applyReplyEvent(c, { kind: 'started', requestId: 'r1' });
    c = applyReplyEvent(c, { kind: 'delta', requestId: 'r1', seq: 0, text: 'Hey' });
    c = applyReplyEvent(c, { kind: 'delta', requestId: 'r1', seq: 1, text: ' there' });
    expect(reply(c)).toMatchObject({ status: 'streaming', text: 'Hey there' });
    c = applyReplyEvent(c, { kind: 'completed', requestId: 'r1', stopReason: 'end_turn' });
    expect(reply(c).status).toBe('done');
    expect(activeRequestId(c)).toBeUndefined();
  });

  it('ignores duplicate deltas and returns the same object (no re-render)', () => {
    const c = applyReplyEvent(base(), { kind: 'delta', requestId: 'r1', seq: 0, text: 'A' });
    expect(applyReplyEvent(c, { kind: 'delta', requestId: 'r1', seq: 0, text: 'A' })).toBe(c);
  });

  it('ignores events for unknown requests', () => {
    const c = base();
    expect(applyReplyEvent(c, { kind: 'started', requestId: 'nope' })).toBe(c);
  });

  it('drops late frames after a local cancel', () => {
    let c = cancelReply(base(), 'r1');
    c = applyReplyEvent(c, { kind: 'delta', requestId: 'r1', seq: 0, text: 'late' });
    expect(reply(c)).toMatchObject({ status: 'cancelled', text: '' });
  });

  it('replaces an empty refusal with a graceful message', () => {
    const c = applyReplyEvent(base(), { kind: 'completed', requestId: 'r1', stopReason: 'refusal' });
    expect(reply(c)).toMatchObject({ status: 'done', text: "Let's talk about something else." });
  });

  it('fails replies and allows retrying only the latest one', () => {
    let c = applyReplyEvent(base(), {
      kind: 'failed',
      requestId: 'r1',
      code: 'rate_limited',
      message: 'Slow down',
      retryable: true,
    });
    expect(reply(c)).toMatchObject({ status: 'error', error: { message: 'Slow down', retryable: true } });
    expect(canRetry(c, 'm2')).toBe(true);
    expect(canRetry(c, 'm1')).toBe(false);
    c = prepareRetry(c, 'm2', 'r2');
    expect(reply(c)).toMatchObject({ status: 'pending', requestId: 'r2', text: '' });
  });

  it('does not allow retrying non-retryable failures', () => {
    const c = applyReplyEvent(base(), { kind: 'failed', requestId: 'r1', code: 'bad', message: 'No', retryable: false });
    expect(canRetry(c, 'm2')).toBe(false);
  });

  it('fails in-flight replies when the connection drops', () => {
    expect(reply(failInFlight(base(), 'Connection lost.'))).toMatchObject({ status: 'error', error: { retryable: true } });
    expect(reply(failInFlight(base(), 'Connection lost.', 'connection_lost'))?.error?.code).toBe('connection_lost');
  });

  it('history excludes pending placeholders and respects the window', () => {
    expect(toHistory(base())).toEqual([
      { role: 'assistant', content: 'Hello traveller' },
      { role: 'user', content: 'Hi Nova' },
    ]);
    expect(toHistory(base(), 1)).toEqual([{ role: 'user', content: 'Hi Nova' }]);
  });

  it('normalises user text', () => {
    expect(normaliseUserText('   ')).toBeNull();
    expect(normaliseUserText('  hi ')).toBe('hi');
    expect(normaliseUserText('x'.repeat(3000))).toHaveLength(2000);
  });
});
