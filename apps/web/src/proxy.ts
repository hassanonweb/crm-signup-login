import { NextResponse, type NextRequest } from 'next/server';

import { apiUrl } from '@/lib/api-url';

/**
 * Passes /api/* through to the NestJS API, so the browser only ever talks to this origin.
 * The session cookie is then first-party and no CORS is needed. The API's address is not a secret:
 * Next names it in a response header. Unlike rewrites in next.config, this reads API_URL when the server runs, not when it is built.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(apiUrl(`/${pathname.slice(1)}${search}`));
}

export const config = { matcher: '/api/:path*' };
