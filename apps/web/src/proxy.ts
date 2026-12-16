// Sets the Content-Security-Policy on every response it runs for (#512):
// a page gets a fresh nonce, set on the request too so Next puts it on the
// page's scripts; anything else gets the policy for scripts and data.
// The other security headers are in next.config.ts.
import { NextResponse, type NextRequest } from 'next/server';
import { isPage, newNonce, pagePolicy, scriptPolicy } from './lib/csp';

const CSP = 'Content-Security-Policy';

export function proxy(request: NextRequest): NextResponse {
  const dev = process.env.NODE_ENV === 'development';
  const policy = isPage(request.nextUrl.pathname)
    ? pagePolicy(newNonce(), dev)
    : scriptPolicy(dev);
  const headers = new Headers(request.headers);
  headers.set(CSP, policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(CSP, policy);
  return response;
}

// Not Next's own build output, which is never a page and needs no policy
// of its own. Prefetches included: the engine's files are prefetched and
// then cached for a year, so they must carry their policy from the start.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
