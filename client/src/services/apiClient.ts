// The ONE place where the frontend talks to the backend.
// - Sends and receives JSON
// - Sends the session cookie automatically (same origin)
// - Adds an Idempotency-Key to every change, so a retry never pays a reward twice
import type { ApiErrorBody } from '@riverbound/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function newActionKey(): string {
  return crypto.randomUUID();
}

type Options = { body?: unknown; actionKey?: string; signal?: AbortSignal };

// If the API server restarts (for example `node --watch` in development), a request can be cut off
// (ECONNRESET) or refused for a few seconds. We try again with the SAME Idempotency-Key, so the server
// either finishes the action once or returns the saved result: a retry never pays or costs twice.
const RETRY_DELAYS_MS = [500, 1000, 2000, 4000];

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });

/** The server could not be reached at all (not an answer from our API, which always sends a JSON error). */
function unreachable(response: Response, data: unknown): boolean {
  if ([500, 502, 503, 504].includes(response.status)) return data === null; // e.g. the dev proxy's "http proxy error"
  return false;
}

async function request<T>(method: 'GET' | 'POST' | 'PATCH', path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = options.actionKey ?? newActionKey();
  }

  let response: Response | null = null;
  let data: unknown = null;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await fetch(`/api${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        body: method === 'GET' ? undefined : JSON.stringify(options.body ?? {}),
        signal: options.signal,
      });
      data = (await response.json().catch(() => null)) as unknown;
      if (!unreachable(response, data)) break;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      response = null;
    }
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined) break;
    await wait(delay, options.signal);
  }
  if (!response || unreachable(response, data)) {
    throw new ApiError(0, 'NETWORK', 'Connection lost. Reconnect to continue.');
  }

  if (!response.ok) {
    const body = data as Partial<ApiErrorBody> | null;
    throw new ApiError(response.status, body?.error?.code ?? 'UNKNOWN', body?.error?.message ?? 'Something went wrong.');
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, { signal }),
  post: <T>(path: string, body?: unknown, actionKey?: string) => request<T>('POST', path, { body, actionKey }),
};
