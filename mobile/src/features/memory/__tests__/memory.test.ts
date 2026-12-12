import { HttpClient } from '@/shared/data/HttpClient';

import { MemoryService } from '../application/MemoryService';
import { MemoryGatewayImpl, toMemory } from '../data/MemoryGatewayImpl';
import { checkMemoryText } from '../domain/Memory';
import { MemoryGateway } from '../domain/ports';
import { createMemoryAdapters, createMemoryModule } from '../module';

const wire = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  character_id: 'nova',
  category: 'event',
  text: 'Their exam is on Friday',
  importance: 4,
  source: 'auto',
  created_at: 10,
  updated_at: 20,
  ...over,
});

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: unknown;
}

function fakeServer(respond: (call: Call) => { status?: number; body?: unknown }) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    const call: Call = {
      url,
      method: init.method ?? 'GET',
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
    calls.push(call);
    const { status = 200, body } = respond(call);
    return { ok: status < 400, status, json: async () => body } as Response;
  }) as typeof fetch;
  return { calls, http: new HttpClient('http://api', 1000, fetchImpl) };
}

describe('toMemory (wire -> domain)', () => {
  it('maps fields and converts seconds to milliseconds', () => {
    expect(toMemory(wire())).toEqual({
      id: 'm1', characterId: 'nova', category: 'event', text: 'Their exam is on Friday', source: 'chat', updatedAt: 20_000,
    });
    expect(toMemory(wire({ source: 'user' }))?.source).toBe('user');
  });

  it('drops malformed records and tolerates unknown categories', () => {
    expect(toMemory(null)).toBeNull();
    expect(toMemory(wire({ id: 3 }))).toBeNull();
    expect(toMemory(wire({ text: '' }))).toBeNull();
    expect(toMemory(wire({ category: 'secret' }))?.category).toBe('other');
    expect(toMemory(wire({ updated_at: 'soon' }))?.updatedAt).toBe(0);
  });
});

describe('MemoryGatewayImpl', () => {
  it('sends the device id in a header, never the URL', async () => {
    const { calls, http } = fakeServer(() => ({ body: { enabled: true, memories: [wire(), { junk: true }] } }));
    const gateway = new MemoryGatewayImpl(http, () => 'device-123');

    const result = await gateway.list('nova');

    expect(calls[0]).toMatchObject({ url: 'http://api/v1/characters/nova/memories', method: 'GET' });
    expect(calls[0]!.headers['X-Device-Id']).toBe('device-123');
    expect(calls[0]!.url).not.toContain('device-123');
    expect(result.enabled).toBe(true);
    expect(result.memories.map((m) => m.id)).toEqual(['m1']);
  });

  it('treats a missing list as empty and memory as on unless the server says off', async () => {
    const { http } = fakeServer(() => ({ body: {} }));
    expect(await new MemoryGatewayImpl(http, () => 'd').list('nova')).toEqual({ enabled: true, memories: [] });
    const off = fakeServer(() => ({ body: { enabled: false, memories: 'nope' } }));
    expect(await new MemoryGatewayImpl(off.http, () => 'd').list('nova')).toEqual({ enabled: false, memories: [] });
  });

  it('uses the right method and path for every change', async () => {
    const { calls, http } = fakeServer((call) =>
      call.method === 'DELETE' ? { status: 204 } : call.method === 'PUT' ? { body: { enabled: false } } : { body: wire() },
    );
    const gateway = new MemoryGatewayImpl(http, () => 'device-123');

    await gateway.add('nova', 'hello');
    await gateway.edit('m1', 'changed');
    await gateway.remove('m1');
    await gateway.setEnabled('nova', false);
    await gateway.forgetAll('nova');

    expect(calls.map((c) => `${c.method} ${c.url.replace('http://api', '')}`)).toEqual([
      'POST /v1/characters/nova/memories',
      'PATCH /v1/memories/m1',
      'DELETE /v1/memories/m1',
      'PUT /v1/characters/nova/memory',
      'DELETE /v1/characters/nova/memories',
    ]);
    expect(calls[0]!.body).toEqual({ text: 'hello' });
    expect(calls[1]!.body).toEqual({ text: 'changed' });
    expect(calls[3]!.body).toEqual({ enabled: false });
    expect(calls.every((c) => c.headers['X-Device-Id'] === 'device-123')).toBe(true);
  });

  it('refuses ids that could change the path, and unexpected responses', async () => {
    const { calls, http } = fakeServer(() => ({ body: { nope: true } }));
    const gateway = new MemoryGatewayImpl(http, () => 'd');
    expect(() => gateway.remove('../admin')).toThrow(expect.objectContaining({ code: 'invalid' }));
    await expect(gateway.list('a/b')).rejects.toMatchObject({ code: 'invalid' });
    expect(calls).toHaveLength(0);
    await expect(gateway.add('nova', 'x')).rejects.toMatchObject({ code: 'server' });
  });
});

describe('MemoryService', () => {
  const gateway = (): jest.Mocked<MemoryGateway> => ({
    list: jest.fn().mockResolvedValue({ enabled: true, memories: [] }),
    add: jest.fn().mockResolvedValue(toMemory(wire())),
    edit: jest.fn().mockResolvedValue(toMemory(wire())),
    remove: jest.fn().mockResolvedValue(undefined),
    setEnabled: jest.fn().mockResolvedValue(undefined),
    forgetAll: jest.fn().mockResolvedValue(undefined),
  });

  it('trims text and validates it before calling the server', async () => {
    const g = gateway();
    const service = new MemoryService(g);
    await service.add('nova', '  likes jazz  ');
    expect(g.add).toHaveBeenCalledWith('nova', 'likes jazz');
    await expect(service.add('nova', '   ')).rejects.toMatchObject({ code: 'invalid', message: 'Write something to remember.' });
    await expect(service.edit('m1', 'x'.repeat(201))).rejects.toMatchObject({ code: 'invalid' });
    expect(g.edit).not.toHaveBeenCalled();
    await service.edit('m1', 'ok');
    expect(g.edit).toHaveBeenCalledWith('m1', 'ok');
  });

  it('passes the rest straight through', async () => {
    const g = gateway();
    const { service } = createMemoryModule({ gateway: g });
    await service.list('nova');
    await service.remove('m1');
    await service.setEnabled('nova', false);
    await service.forgetAll('nova');
    expect(g.list).toHaveBeenCalledWith('nova');
    expect(g.remove).toHaveBeenCalledWith('m1');
    expect(g.setEnabled).toHaveBeenCalledWith('nova', false);
    expect(g.forgetAll).toHaveBeenCalledWith('nova');
  });

  it('builds production adapters', () => {
    const { gateway: g } = createMemoryAdapters({ http: new HttpClient('http://x'), deviceId: () => 'd' });
    expect(g).toBeInstanceOf(MemoryGatewayImpl);
  });
});

describe('checkMemoryText', () => {
  it('flags empty and over-long text', () => {
    expect(checkMemoryText(' ')).toBe('empty');
    expect(checkMemoryText('x'.repeat(201))).toBe('too_long');
    expect(checkMemoryText(` ${'x'.repeat(200)} `)).toBeNull();
  });
});
