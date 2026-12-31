import type { ApiErrorBody, AuthTokens, ErrorCode } from '@jobbuddy/shared';
import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import { getBaseUrl } from '@mobile/api/baseUrl';
import { useSession } from '@mobile/store/session';

/** An error from the API with its stable code, or NETWORK when the server could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK' | 'TIMEOUT',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const http = axios.create({ timeout: 30_000, headers: { accept: 'application/json' } });

/* ---------- dev log (never in release; secrets masked) ---------- */

const SECRET_KEYS = /pass(word)?|apikey|api_key|secret|token|contentbase64|authorization/i;

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(v => redact(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [
      k,
      SECRET_KEYS.test(k) && v ? '•••' : redact(v, depth + 1),
    ]),
  );
}

/**
 * One line per request; everything only for one that failed. Copying and printing whole answers is slow, and it would
 * happen just as a screen opens. They can be read in React Native DevTools, under Network.
 */
function devLog(config: AxiosRequestConfig, started: number, status: number | string, failure?: { data: unknown }) {
  if (!__DEV__) return;
  const line = `[api] ${config.method?.toUpperCase()} ${config.url} → ${status} (${Date.now() - started} ms)`;
  if (!failure) return console.log(line);
  const body: unknown = typeof config.data === 'string' ? safeJson(config.data) : config.data;

  console.log(line, {
    params: config.params as unknown,
    body: redact(body),
    response: redact(failure.data),
  });
}

const safeJson = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

/* ---------- auth ---------- */

/**
 * The API rotates refresh tokens and ends the whole session if one is used twice,
 * so a burst of 401s shares one refresh call.
 */
type Refresh = 'ok' | 'denied' | 'offline';
let refreshing: Promise<Refresh> | null = null;
function refreshSession(): Promise<Refresh> {
  const { refreshToken } = useSession.getState();
  if (!refreshToken) return Promise.resolve('denied');
  refreshing ??= axios
    .post<{ tokens: AuthTokens }>(`${getBaseUrl()}/api/v1/auth/refresh`, { refreshToken }, { timeout: 15_000 })
    .then(res => {
      useSession.getState().setTokens(res.data.tokens.accessToken, res.data.tokens.refreshToken);
      return 'ok' as const;
    })
    // only a real "no" from the server ends the session; a dropped connection or server error does not
    .catch((err: unknown): Refresh =>
      err instanceof AxiosError && err.response && err.response.status < 500 ? 'denied' : 'offline',
    )
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/* ---------- requests ---------- */

/** For calls that wait on outside sites or an AI provider (contact search, AI scoring, rewrites, login checks). */
export const SLOW_TIMEOUT_MS = 3 * 60_000;

type Query = Record<string, string | number | boolean | string[] | null | undefined>;
type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  /** Overrides the default 30 s timeout (long jobs such as a full refresh). */
  timeoutMs?: number;
};

function params(query?: Query) {
  if (!query) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  return out;
}

async function send<T>(path: string, options: Options, retried = false): Promise<T> {
  const token = useSession.getState().accessToken;
  const config: AxiosRequestConfig = {
    url: `${getBaseUrl()}/api/v1${path}`,
    method: options.method ?? 'GET',
    data: options.body,
    params: params(options.query),
    timeout: options.timeoutMs,
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  };
  const started = Date.now();
  try {
    const res = await http.request<T>(config);
    devLog(config, started, res.status);
    return res.data;
  } catch (err) {
    if (!(err instanceof AxiosError)) throw err;
    const status = err.response?.status ?? 0;
    devLog(config, started, status || 'no response', { data: err.response?.data });
    if (!err.response && err.code === AxiosError.ECONNABORTED) {
      throw new ApiError(
        0,
        'TIMEOUT',
        'This is taking longer than usual. It keeps running in the background; check again in a minute.',
      );
    }
    if (!err.response) {
      throw new ApiError(0, 'NETWORK', "Can't reach JobBuddy. Check that the server is running, then try again.");
    }
    if (status === 401 && token && !retried && !path.startsWith('/auth/')) {
      const refreshed = await refreshSession();
      if (refreshed === 'ok') return send<T>(path, options, true);
      if (refreshed === 'denied') useSession.getState().signOut();
    }
    const body = err.response.data as Partial<ApiErrorBody> | undefined;
    const e = body?.error;
    throw new ApiError(status, e?.code ?? 'INTERNAL', e?.message ?? 'Something went wrong. Try again.', e?.details);
  }
}

export const api = <T>(path: string, options: Options = {}) => send<T>(path, options);

/** Field messages from a VALIDATION error, keyed by path ("followUps.0"). */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.code !== 'VALIDATION' || !Array.isArray(err.details)) return {};
  const out: Record<string, string> = {};
  for (const d of err.details as { path?: unknown; message?: unknown }[]) {
    if (typeof d.path === 'string' && typeof d.message === 'string') out[d.path] ??= d.message;
  }
  return out;
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

/**
 * Reads a server-sent event stream (text/event-stream) from the API. Calls onData with each `data:` payload,
 * then onDone when the server sends `event: done` or the stream ends. Returns a function that closes it.
 */
export function openEventStream(
  path: string,
  handlers: { onData: (data: unknown) => void; onDone: () => void },
): () => void {
  const xhr = new XMLHttpRequest();
  let read = 0;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    handlers.onDone();
  };
  const consume = () => {
    const text = xhr.responseText ?? '';
    const end = text.lastIndexOf('\n\n');
    if (end < read) return;
    for (const block of text.slice(read, end).split('\n\n')) {
      const lines = block.split('\n');
      if (lines.some(l => l === 'event: done')) return done();
      const data = lines.filter(l => l.startsWith('data:')).map(l => l.slice(5).trim());
      if (data.length) {
        try {
          handlers.onData(JSON.parse(data.join('\n')));
        } catch {
          // a malformed event is skipped
        }
      }
    }
    read = end + 2;
  };
  xhr.open('GET', `${getBaseUrl()}/api/v1${path}`);
  const token = useSession.getState().accessToken;
  if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`);
  xhr.setRequestHeader('accept', 'text/event-stream');
  xhr.onprogress = consume;
  xhr.onload = () => {
    consume();
    done();
  };
  xhr.onerror = done;
  xhr.send();
  return () => {
    finished = true;
    xhr.abort();
  };
}
