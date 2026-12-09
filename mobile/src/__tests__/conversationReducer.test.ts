import {
  activeRequestId,
  addUserTurn,
  applyServerFrame,
  cancelRequest,
  createConversation,
  failInFlight,
  prepareRetry,
  toWireHistory,
} from '@/features/chat/conversationReducer';
import { Conversation } from '@/features/chat/model';

const base = () => addUserTurn(createConversation('nova', 'Hello traveller'), 'Hi Nova', 'r1');
const reply = (c: Conversation) => c.messages[c.messages.length - 1]!;

describe('conversationReducer', () => {
  it('adds a user turn and a pending assistant placeholder', () => {
    const c = base();
    expect(c.messages.map((m) => [m.role, m.status])).toEqual([
      ['assistant', 'done'],
      ['user', 'done'],
      ['assistant', 'pending'],
    ]);
    expect(activeRequestId(c)).toBe('r1');
  });

  it('streams deltas in order and completes', () => {
    let c = base();
    c = applyServerFrame(c, { type: 'chat.started', request_id: 'r1' });
    c = applyServerFrame(c, { type: 'chat.delta', request_id: 'r1', seq: 0, text: 'Hey' });
    c = applyServerFrame(c, { type: 'chat.delta', request_id: 'r1', seq: 1, text: ' there' });
    expect(reply(c)).toMatchObject({ status: 'streaming', text: 'Hey there' });
    c = applyServerFrame(c, { type: 'chat.completed', request_id: 'r1', stop_reason: 'end_turn', output_tokens: 2 });
    expect(reply(c).status).toBe('done');
    expect(activeRequestId(c)).toBeUndefined();
  });

  it('ignores duplicate deltas and keeps reference equality', () => {
    let c = applyServerFrame(base(), { type: 'chat.delta', request_id: 'r1', seq: 0, text: 'A' });
    const again = applyServerFrame(c, { type: 'chat.delta', request_id: 'r1', seq: 0, text: 'A' });
    expect(again).toBe(c);
    expect(reply(again).text).toBe('A');
  });

  it('drops late frames after a local cancel', () => {
    let c = cancelRequest(base(), 'r1');
    c = applyServerFrame(c, { type: 'chat.delta', request_id: 'r1', seq: 0, text: 'late' });
    expect(reply(c)).toMatchObject({ status: 'cancelled', text: '' });
  });

  it('marks errors and supports retry with a new request id', () => {
    let c = applyServerFrame(base(), {
      type: 'chat.error', request_id: 'r1', code: 'rate_limited', message: 'Slow down', retryable: true,
    });
    expect(reply(c)).toMatchObject({ status: 'error', error: { message: 'Slow down', retryable: true } });
    c = prepareRetry(c, reply(c).id, 'r2');
    expect(reply(c)).toMatchObject({ status: 'pending', requestId: 'r2', text: '' });
  });

  it('fails in-flight replies when the connection drops', () => {
    const c = failInFlight(base(), 'Connection lost.');
    expect(reply(c)).toMatchObject({ status: 'error', error: { retryable: true } });
  });

  it('wire history excludes pending placeholders and keeps the window', () => {
    const history = toWireHistory(base());
    expect(history).toEqual([
      { role: 'assistant', content: 'Hello traveller' },
      { role: 'user', content: 'Hi Nova' },
    ]);
    expect(toWireHistory(base(), 1)).toEqual([{ role: 'user', content: 'Hi Nova' }]);
  });
});
