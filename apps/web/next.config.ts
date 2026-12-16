import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// `next build` runs in apps/web; the workspace root is two levels up.
const workspaceRoot = path.resolve(process.cwd(), '../..');

// On every page in every environment: no other site may frame one
// (clickjacking), no plugin object loads, no injected <base> or form sends
// a page's links or fields to another site, no browser may guess a
// response's type, no URL is sent to another site as the referrer (an
// invite link carries its token in the path, /invite/<token>), and a
// browser that has seen the site keeps to https for a year (this host only:
// includeSubDomains would bind every subdomain for that year, and browsers
// cannot be told to forget it).
// form-action 'self' leaves the Google and Lichess sign-in alone: Better
// Auth's client starts it with fetch and then navigates by script, which
// no form submission governs.
// Everything else loads from this site only (#509): scripts, styles,
// fonts (next/font serves them), workers (the engine, the service worker)
// and every fetch, so an injected script could neither load more code nor
// send anything to another site. Images also from data: URLs (the board's
// pieces and squares are inline SVG). Scripts may be inline because Next
// streams the page's data in inline scripts; nonces would need a proxy and
// every page rendered per request, so that is a later step.
// 'wasm-unsafe-eval' lets the engine compile its WebAssembly (ADR 0011);
// `next dev` alone also needs 'unsafe-eval' for React's development build.
const DEV_EVAL = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${DEV_EVAL}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000',
  },
];

const config: NextConfig = {
  // A self-contained server in .next/standalone, which the Dockerfile copies
  // into the production image (ADR 0010).
  output: 'standalone',
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  transpilePackages: [
    '@mychess/domain',
    '@mychess/chess',
    '@mychess/db',
    '@mychess/integrations',
  ],
  poweredByHeader: false,
  // `next dev` would otherwise write AGENTS.md and CLAUDE.md into apps/web;
  // this repo's agent rules live in its own CLAUDE.md and docs/.
  agentRules: false,
  reactStrictMode: true,
  // A PGN upload is posted as text to a server action: up to 2 MB (R-66)
  // plus the form's own overhead. The action re-checks every limit.
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
  // The FIDE ID search was the Opponents tab at /fide before Games (#434),
  // then the Opponents part of Games; it is the Players tab now (R-309).
  // The Coach section's player pages were /coach/players/... before the
  // Coach section called its players Students (#492, R-310).
  redirects: () =>
    Promise.resolve([
      { source: '/fide', destination: '/players', permanent: true },
      { source: '/games/opponents', destination: '/players', permanent: true },
      {
        source: '/coach/players/:path*',
        destination: '/coach/students/:path*',
        permanent: true,
      },
    ]),
  headers: () =>
    Promise.resolve([
      { source: '/:path*', headers: SECURITY_HEADERS },
      // The FIDE ID search (#316, security requirements of task 4): an
      // opponent's ID is typed there, so no URL leaves it as a referrer,
      // not even to this site. Next applies the last matching value of a
      // header, so this one wins on /players.
      {
        source: '/players',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      // The engine binaries (ADR 0011): each version has its own folder, so
      // they never change under their address. Only the .js and .wasm in a
      // version folder: the licence, the source note and any address that
      // is not a file (a 404 included) are not cached for a year.
      {
        source: '/engine/:version/:file([^/]+\\.(?:js|wasm))',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]),
};

// next-intl without locale routing: one language, English
// (src/i18n/request.ts).
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default withNextIntl(config);
