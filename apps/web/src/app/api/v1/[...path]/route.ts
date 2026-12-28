import { NextResponse, type NextRequest } from 'next/server';
import type { AuthTokens } from '@jobbuddy/shared';
import {
  ACCESS_COOKIE,
  API_URL,
  CSRF_HEADER,
  CSRF_VALUE,
  forbidden,
  setSession,
  unauthorized,
} from '@web/server/session';

/**
 * Same-origin proxy to the API: adds the access token from the httpOnly cookie.
 * A 401 goes back to the browser, which refreshes the session once and retries (see lib/api.ts).
 */
async function forward(req: NextRequest, ctx: RouteContext<'/api/v1/[...path]'>) {
  if (req.method !== 'GET' && req.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    return NextResponse.json(forbidden(), { status: 403 });
  }
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.json(unauthorized(), { status: 401 });

  const { path } = await ctx.params;
  if (path[0] === 'auth') return NextResponse.json(forbidden(), { status: 403 }); // auth has its own handlers
  const url = `${API_URL}/api/v1/${path.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;

  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    accept: req.headers.get('accept') === 'text/event-stream' ? 'text/event-stream' : 'application/json',
  };
  const type = req.headers.get('content-type');
  if (type) headers['content-type'] = type;

  const upstream = await fetch(url, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(),
    cache: 'no-store',
    signal: req.signal, // a closed live stream in the browser closes the upstream one too
  });
  if (path.join('/') === 'account/password' && upstream.ok) {
    // every refresh token was revoked: keep this browser signed in with the fresh pair
    const { tokens } = (await upstream.json()) as { tokens: AuthTokens };
    const res = new NextResponse(null, { status: 204 });
    setSession(res, tokens);
    return res;
  }
  if (upstream.status === 204) return new NextResponse(null, { status: 204 });
  const contentType = upstream.headers.get('content-type') ?? 'application/json';
  const disposition = upstream.headers.get('content-disposition'); // a file's name
  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': contentType,
      'cache-control': 'no-store',
      ...(disposition ? { 'content-disposition': disposition } : {}),
      // live progress streams (text/event-stream) pass through unbuffered
      ...(contentType.startsWith('text/event-stream') ? { 'x-accel-buffering': 'no' } : {}),
    },
  });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
