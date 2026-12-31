import { NextResponse, type NextRequest } from 'next/server';
import type { AuthResponse, AuthTokens } from '@jobbuddy/shared';
import {
  API_URL,
  CSRF_HEADER,
  CSRF_VALUE,
  REFRESH_COOKIE,
  clearSession,
  forbidden,
  setSession,
  unauthorized,
} from '@web/server/session';
import { requestTexts } from '@web/i18n/request';

/**
 * Login, signup, refresh and logout. Tokens from the API go into httpOnly cookies here and never reach
 * browser JavaScript; the browser gets only the user.
 */
export async function POST(req: NextRequest, ctx: RouteContext<'/api/auth/[action]'>) {
  if (req.headers.get(CSRF_HEADER) !== CSRF_VALUE) return NextResponse.json(forbidden(), { status: 403 });
  const { action } = await ctx.params;

  switch (action) {
    case 'login':
    case 'signup': {
      const upstream = await callApi(`/api/v1/auth/${action}`, await req.text());
      if (!upstream.ok) return passError(upstream);
      const { user, tokens } = (await upstream.json()) as AuthResponse;
      const res = NextResponse.json({ user }, { status: upstream.status });
      setSession(res, tokens);
      return res;
    }
    case 'refresh': {
      const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
      if (!refreshToken) return NextResponse.json(unauthorized(), { status: 401 });
      const upstream = await callApi('/api/v1/auth/refresh', JSON.stringify({ refreshToken }));
      if (!upstream.ok) {
        const res = NextResponse.json(unauthorized(), { status: 401 });
        clearSession(res);
        return res;
      }
      const { tokens } = (await upstream.json()) as { tokens: AuthTokens };
      const res = NextResponse.json({ ok: true });
      setSession(res, tokens);
      return res;
    }
    case 'logout': {
      const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
      // best effort: the session ends on this device whatever the API says
      if (refreshToken) await callApi('/api/v1/auth/logout', JSON.stringify({ refreshToken })).catch(() => null);
      const res = new NextResponse(null, { status: 204 });
      clearSession(res);
      return res;
    }
    default:
      return NextResponse.json(
        { error: { code: 'NOT_FOUND', message: (await requestTexts())('errors.notFound') } },
        { status: 404 },
      );
  }
}

function callApi(path: string, body: string) {
  return fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body,
    cache: 'no-store',
  });
}

async function passError(upstream: Response) {
  return new NextResponse(await upstream.text(), {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
