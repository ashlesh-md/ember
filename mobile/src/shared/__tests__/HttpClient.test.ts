import { HttpClient } from '../data/HttpClient';

const jsonResponse = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('HttpClient', () => {
  it('maps network failures and HTTP errors to AppError', async () => {
    const offline = new HttpClient('http://x', 1000, async () => {
      throw new TypeError('Network request failed');
    });
    await expect(offline.getJson('/a')).rejects.toMatchObject({ code: 'network', retryable: true });

    const notFound = new HttpClient('http://x', 1000, async () => jsonResponse({}, 404));
    await expect(notFound.getJson('/a')).rejects.toMatchObject({ code: 'not_found', retryable: false });
  });

  it('returns parsed JSON on success', async () => {
    const ok = new HttpClient('http://x', 1000, async () => jsonResponse({ hello: 'world' }));
    await expect(ok.getJson('/a')).resolves.toEqual({ hello: 'world' });
  });

  it('marks 5xx retryable and 4xx not', async () => {
    const down = new HttpClient('http://x', 1000, async () => jsonResponse({}, 503));
    await expect(down.getJson('/a')).rejects.toMatchObject({ code: 'server', retryable: true });
    const bad = new HttpClient('http://x', 1000, async () => jsonResponse({}, 400));
    await expect(bad.getJson('/a')).rejects.toMatchObject({ code: 'server', retryable: false });
  });

  it('maps a body that is not JSON to a server error', async () => {
    const html = new HttpClient('http://x', 1000, async () =>
      ({ ok: true, status: 200, json: async () => JSON.parse('<html>') }) as Response,
    );
    await expect(html.getJson('/a')).rejects.toMatchObject({ code: 'server' });
  });

  it('times out a server that sends headers and then stalls the body', async () => {
    jest.useFakeTimers();
    try {
      const stalled = new HttpClient('http://x', 1000, async (_url, init) =>
        ({
          ok: true,
          status: 200,
          // Like fetch: the body read rejects once the request is aborted.
          json: () =>
            new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
        }) as Response,
      );
      const result = expect(stalled.getJson('/a')).rejects.toMatchObject({ code: 'network', retryable: true });
      await jest.advanceTimersByTimeAsync(1000);
      await result;
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('HttpClient write methods', () => {
  it('sends JSON with merged headers and returns nothing for 204', async () => {
    const seen: { method?: string; headers?: unknown; body?: unknown }[] = [];
    const client = new HttpClient('http://x', 1000, async (_url, init) => {
      seen.push({ method: init?.method, headers: init?.headers, body: init?.body });
      return init?.method === 'DELETE' ? jsonResponse(null, 204) : jsonResponse({ ok: true });
    });
    await expect(client.putJson('/a', { a: 1 }, { 'X-Device-Id': 'd' })).resolves.toEqual({ ok: true });
    await expect(client.patchJson('/a', { b: 2 })).resolves.toEqual({ ok: true });
    await expect(client.delete('/a', { 'X-Device-Id': 'd' })).resolves.toBeUndefined();
    await expect(client.getJson('/a', { 'X-Device-Id': 'd' })).resolves.toEqual({ ok: true });
    expect(seen[0]).toEqual({ method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Device-Id': 'd' }, body: '{"a":1}' });
    expect(seen[1]!.method).toBe('PATCH');
    expect(seen[2]).toEqual({ method: 'DELETE', headers: { 'X-Device-Id': 'd' }, body: undefined });
  });
});
