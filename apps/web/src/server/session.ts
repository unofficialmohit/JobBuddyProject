import 'server-only';
import type { NextResponse } from 'next/server';
import type { AuthTokens } from '@jobbuddy/shared';
import { tx } from '@web/i18n';

/** Where the route handlers send API calls. Server-side only: the browser talks to this app, never to the API. */
export const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

export const ACCESS_COOKIE = 'jb_at';
export const REFRESH_COOKIE = 'jb_rt';
/** Must match the API's REFRESH_TOKEN_TTL_DAYS (default 30). */
const REFRESH_MAX_AGE = 30 * 86_400;

/** Browsers cannot send this header cross-site without a CORS preflight, which this app never allows. */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'jobbuddy';

const base = { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production' } as const;

export function setSession(res: NextResponse, tokens: AuthTokens) {
  res.cookies.set(ACCESS_COOKIE, tokens.accessToken, { ...base, maxAge: tokens.accessTokenExpiresIn });
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, { ...base, maxAge: REFRESH_MAX_AGE });
}

export function clearSession(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, '', { ...base, maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { ...base, maxAge: 0 });
}

export const unauthorized = () => ({ error: { code: 'UNAUTHORIZED', message: tx('errors.loginAgain') } }) as const;
export const forbidden = () => ({ error: { code: 'UNAUTHORIZED', message: tx('errors.blocked') } }) as const;
