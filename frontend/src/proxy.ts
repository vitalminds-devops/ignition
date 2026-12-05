import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { loginPath } from '@/features/auth/session';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname !== '/login' && !request.headers.get('cookie'))
    return NextResponse.redirect(
      new URL(loginPath(pathname + search), request.nextUrl),
    );

  const headers = new Headers(request.headers);
  headers.set('x-ignition-path', pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/((?!api/|_next/|healthz$|favicon.ico$|ignite-mark\\.svg$).*)'],
};
