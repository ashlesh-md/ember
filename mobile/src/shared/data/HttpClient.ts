import { AppError } from '@/shared/domain/errors';

type Headers = Record<string, string>;

/** Minimal JSON HTTP client. Every failure surfaces as a domain AppError. */
export class HttpClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 8_000,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  getJson<T>(path: string, headers?: Headers): Promise<T> {
    return this.request<T>(path, { headers });
  }

  postJson<T>(path: string, body: unknown, headers?: Headers): Promise<T> {
    return this.send<T>('POST', path, body, headers);
  }

  putJson<T>(path: string, body: unknown, headers?: Headers): Promise<T> {
    return this.send<T>('PUT', path, body, headers);
  }

  patchJson<T>(path: string, body: unknown, headers?: Headers): Promise<T> {
    return this.send<T>('PATCH', path, body, headers);
  }

  /** Resolves once the server confirms; a 204 has no body to parse. */
  delete(path: string, headers?: Headers): Promise<void> {
    return this.request<void>(path, { method: 'DELETE', headers });
  }

  private send<T>(method: string, path: string, body: unknown, headers?: Headers): Promise<T> {
    return this.request<T>(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    // One deadline for the whole exchange, body included: a server that sends
    // headers and then stalls must not hang the request forever.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let res: Response;
      try {
        res = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, signal: controller.signal });
      } catch {
        throw new AppError('network', "Can't reach the server. Is the backend running?", true);
      }
      if (res.status === 404) throw new AppError('not_found', 'Not found.', false);
      if (!res.ok) throw new AppError('server', `Server error (${res.status}).`, res.status >= 500);
      if (res.status === 204) return undefined as T;
      try {
        return (await res.json()) as T;
      } catch {
        throw controller.signal.aborted
          ? new AppError('network', 'The server took too long to respond.', true)
          : new AppError('server', 'Unexpected response from server.', false);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
