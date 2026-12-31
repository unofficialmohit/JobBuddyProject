import type { ApiErrorBody, ErrorCode } from '@jobbuddy/shared';
import { tx } from '@web/i18n';

/** An error from the API, with the stable code from @jobbuddy/shared and a message ready to show. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | string[] | null | undefined>;
};

const CSRF = { 'x-requested-with': 'jobbuddy' };

/**
 * The API rotates refresh tokens and ends the whole session if one is used twice, so a burst of
 * 401s shares one refresh call.
 */
let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', headers: CSRF })
    .then(r => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function toLogin() {
  const next = window.location.pathname + window.location.search;
  // a full reload on purpose: it drops every cached query that belonged to the ended session
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}

function queryString(query: Options['query']): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

async function send(url: string, options: Options): Promise<Response> {
  const hasBody = options.body !== undefined;
  try {
    return await fetch(url, {
      method: options.method ?? 'GET',
      headers: { accept: 'application/json', ...CSRF, ...(hasBody ? { 'content-type': 'application/json' } : {}) },
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', tx('errors.offline'));
  }
}

async function toError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as Partial<ApiErrorBody> | null;
  const err = body?.error;
  return new ApiError(res.status, err?.code ?? 'INTERNAL', err?.message ?? tx('errors.generic'), err?.details);
}

/** Call the API through this app's same-origin proxy. `path` is relative to /api/v1. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const url = `/api/v1${path}${queryString(options.query)}`;
  let res = await send(url, options);
  if (res.status === 401) {
    if (!(await refreshSession())) {
      toLogin();
      throw new ApiError(401, 'UNAUTHORIZED', tx('errors.loginAgain'));
    }
    res = await send(url, options);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Login, signup and logout go to this app's own handlers, which keep the tokens in httpOnly cookies. */
export async function authCall<T>(action: 'login' | 'signup' | 'logout', body?: unknown): Promise<T> {
  const res = await send(`/api/auth/${action}`, { method: 'POST', body });
  if (!res.ok) throw await toError(res);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** What went wrong, in words to show. */
export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : tx('errors.generic'));

/** Field errors from a VALIDATION response, keyed by field path ("salaryMax", "links.github"). */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.code !== 'VALIDATION' || !Array.isArray(err.details)) return {};
  const out: Record<string, string> = {};
  for (const issue of err.details as { path?: string; message?: string }[]) {
    if (issue.path && issue.message && !out[issue.path]) out[issue.path] = issue.message;
  }
  return out;
}
