/**
 * Small HTTP client for job sources: timeout, limited retries on 429/5xx (honouring a short Retry-After),
 * a response size cap and a clear User-Agent. `fetch` is injectable so tests never touch the network.
 */

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type HttpOptions = {
  fetch?: FetchLike;
  timeoutMs?: number;
  retries?: number;
  maxBytes?: number;
  userAgent?: string;
};

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
    message: string,
    /** start of the response body for error statuses, for APIs that put the reason there */
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Per-call options: `timeoutMs` and `retries` override the client's settings. */
type Init = RequestInit & { timeoutMs?: number; retries?: number };

export function createHttp(opts: HttpOptions = {}) {
  const doFetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const defaultRetries = opts.retries ?? 2;
  const maxBytes = opts.maxBytes ?? 15 * 1024 * 1024;
  const userAgent = opts.userAgent ?? 'JobBuddy/0.1 (personal job search assistant)';

  async function request(
    url: string,
    { timeoutMs: callTimeout, retries: callRetries, ...init }: Init = {},
  ): Promise<string> {
    const retries = callRetries ?? defaultRetries;
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await doFetch(url, {
          ...init,
          headers: { 'user-agent': userAgent, accept: 'application/json, text/html, */*', ...init.headers },
          signal: AbortSignal.timeout(callTimeout ?? timeoutMs),
          redirect: 'follow',
        });
        if (res.status === 429 || res.status >= 500) {
          const retryAfter = Number(res.headers.get('retry-after'));
          lastError = new HttpError(url, res.status, `HTTP ${res.status}`);
          if (attempt < retries)
            await sleep(Math.min(Number.isFinite(retryAfter) ? retryAfter * 1000 : 1500 * (attempt + 1), 10_000));
          continue;
        }
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          throw new HttpError(url, res.status, `HTTP ${res.status}`, detail.slice(0, 500));
        }
        const length = Number(res.headers.get('content-length'));
        if (length > maxBytes) throw new HttpError(url, res.status, `response too large (${length} bytes)`);
        const body = await res.text();
        if (body.length > maxBytes) throw new HttpError(url, res.status, 'response too large');
        return body;
      } catch (err) {
        if (err instanceof HttpError && err.status < 500 && err.status !== 429) throw err;
        lastError = err;
        if (attempt < retries) await sleep(1000 * (attempt + 1));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  const parseJson = <T>(url: string, body: string): T => {
    try {
      return JSON.parse(body) as T;
    } catch {
      throw new HttpError(url, 200, 'response is not JSON');
    }
  };

  return {
    text: (url: string, init?: Init) => request(url, init),
    json: async <T = unknown>(url: string, init?: Init): Promise<T> => parseJson<T>(url, await request(url, init)),
    postJson: async <T = unknown>(url: string, body: unknown, init: Init = {}): Promise<T> =>
      parseJson<T>(
        url,
        await request(url, {
          ...init,
          method: 'POST',
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json', ...init.headers },
        }),
      ),
  };
}

export type Http = ReturnType<typeof createHttp>;

/** Runs `fn` over items with at most `limit` in flight. Failures are returned, not thrown. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i]!) };
      } catch (reason) {
        results[i] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
