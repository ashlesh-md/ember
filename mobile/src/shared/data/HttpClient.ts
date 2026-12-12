import { AppError } from '@/shared/domain/errors';

/** Minimal JSON HTTP client. Every failure surfaces as a domain AppError. */
export class HttpClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 8_000,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  async getJson<T>(path: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, { signal: controller.signal });
    } catch {
      throw new AppError('network', "Can't reach the server. Is the backend running?", true);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404) throw new AppError('not_found', 'Not found.', false);
    if (!res.ok) throw new AppError('server', `Server error (${res.status}).`, res.status >= 500);
    try {
      return (await res.json()) as T;
    } catch {
      throw new AppError('server', 'Unexpected response from server.', false);
    }
  }
}
