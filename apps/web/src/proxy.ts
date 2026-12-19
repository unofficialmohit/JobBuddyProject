import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = ['/login', '/signup'];
// Same name as REFRESH_COOKIE in server/session.ts (proxy runs separately, so it does not import it).
const SESSION_COOKIE = 'jb_rt';

/** Pages need a session; login and signup are for visitors without one. The API checks the token itself. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.has(SESSION_COOKIE);
  const isPublic = PUBLIC.some(p => pathname === p);

  if (!hasSession && !isPublic) {
    const url = new URL('/login', req.url);
    if (pathname !== '/') url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  if (hasSession && isPublic) return NextResponse.redirect(new URL('/dashboard', req.url));
  return NextResponse.next();
}

export const config = {
  // pages only: not the route handlers, build files, or files with an extension
  matcher: ['/((?!api|_next|.*\\..*).*)'],
};
