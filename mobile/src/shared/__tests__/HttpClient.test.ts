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
});
