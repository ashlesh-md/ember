import { API_URL } from '../config';

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** GET JSON with a timeout: a hung request should never freeze a loading spinner. */
export async function getJson<T>(path: string, timeoutMs = 8_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: controller.signal });
    if (!res.ok) throw new HttpError(`Request failed (${res.status})`, res.status);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError("Can't reach the server. Is the backend running?");
  } finally {
    clearTimeout(timer);
  }
}
