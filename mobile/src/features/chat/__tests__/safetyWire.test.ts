import { HttpClient } from '@/shared/data/HttpClient';

import { FeedbackGatewayImpl } from '../data/FeedbackGatewayImpl';
import { parseServerFrame } from '../data/realtime/protocol';
import { toReplyEvent } from '../data/realtime/WebSocketChatGateway';
import { sanitiseStoredConversations } from '../data/storedConversations';

const safety = (helplines: unknown) => JSON.stringify({ type: 'chat.safety', request_id: 'r1', kind: 'crisis', helplines });

describe('chat.safety frame', () => {
  it('parses and maps to a crisis event', () => {
    const frame = parseServerFrame(safety([{ name: 'Tele-MANAS', phone: '14416' }, { name: 'Find a helpline', url: 'https://findahelpline.com' }]));
    expect(frame).not.toBeNull();
    expect(toReplyEvent(frame!)).toEqual({
      kind: 'crisis',
      requestId: 'r1',
      helplines: [
        { name: 'Tele-MANAS', phone: '14416', url: undefined },
        { name: 'Find a helpline', phone: undefined, url: 'https://findahelpline.com' },
      ],
    });
  });

  it.each([
    ['no helplines', []],
    ['not a list', 'call someone'],
    ['a non-https link', [{ name: 'x', url: 'javascript:alert(1)' }]],
    ['letters in a phone number', [{ name: 'x', phone: 'tel:123;evil' }]],
    ['a missing name', [{ phone: '988' }]],
    ['too many', Array.from({ length: 11 }, () => ({ name: 'x' }))],
  ])('drops a frame with %s', (_, helplines) => {
    expect(parseServerFrame(safety(helplines))).toBeNull();
  });
});

describe('feedback gateway', () => {
  function client() {
    const calls: { url: string; body: unknown }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify({ id: 'f1' }), { status: 201 });
    }) as unknown as typeof fetch;
    return { calls, gateway: new FeedbackGatewayImpl(new HttpClient('http://api', 1000, fetchImpl)) };
  }

  it('posts ratings in wire format', async () => {
    const { calls, gateway } = client();
    await gateway.rate({ messageId: 'm1', characterId: 'nova', value: -1, reasons: ['too_long'] });
    expect(calls).toEqual([{ url: 'http://api/v1/ratings', body: { message_id: 'm1', character_id: 'nova', value: -1, reasons: ['too_long'] } }]);
  });

  it('posts reports with a trimmed note and excerpt', async () => {
    const { calls, gateway } = client();
    await gateway.report({ messageId: 'm1', characterId: 'nova', reason: 'other', note: 'n'.repeat(600), excerpt: [{ role: 'assistant', content: 'hi' }] });
    await gateway.report({ messageId: 'm2', characterId: 'nova', reason: 'sexual', excerpt: [{ role: 'user', content: 'x' }] });
    expect(calls[0]!.url).toBe('http://api/v1/reports');
    expect((calls[0]!.body as { note: string }).note).toHaveLength(500);
    expect(calls[1]!.body).not.toHaveProperty('note');
  });
});

describe('stored Release 1 fields', () => {
  const stored = (message: Record<string, unknown>) =>
    sanitiseStoredConversations({
      nova: { characterId: 'nova', updatedAt: 1, messages: [{ id: 'm1', role: 'assistant', text: 'hi', createdAt: 1, status: 'done', ...message }] },
    }).nova!.messages[0]!;

  it('keeps valid versions, rating, report, safety and error code', () => {
    expect(
      stored({
        versions: ['a', 'b', 'c', 'd'],
        selectedVersion: 1,
        rating: -1,
        reported: true,
        safety: { kind: 'crisis', acknowledged: true, helplines: [{ name: 'KIRAN', phone: '18005990019' }] },
        status: 'error',
        error: { message: 'x', retryable: false, code: 'blocked_output' },
      }),
    ).toMatchObject({
      versions: ['b', 'c', 'd'],
      selectedVersion: 1,
      rating: -1,
      reported: true,
      safety: { kind: 'crisis', acknowledged: true, helplines: [{ name: 'KIRAN', phone: '18005990019' }] },
      error: { code: 'blocked_output' },
    });
  });

  it('drops bad values', () => {
    const m = stored({
      versions: ['a', 3],
      rating: 5,
      reported: 'yes',
      safety: { kind: 'crisis', helplines: [{ name: 'x', url: 'http://not-https' }, { nope: 1 }] },
    });
    expect(m.versions).toBeUndefined();
    expect(m.rating).toBeUndefined();
    expect(m.reported).toBeUndefined();
    expect(m.safety).toEqual({ kind: 'crisis', helplines: [{ name: 'x' }] });
    expect(stored({ versions: ['a'], selectedVersion: 4 }).selectedVersion).toBeUndefined();
    expect(stored({ safety: { kind: 'other', helplines: [] } }).safety).toBeUndefined();
  });
});
