import { describe, expect, it } from 'vitest';
import config from '../../next.config';

describe('the security headers on every page', () => {
  it('forbid framing, plugins, a foreign base or form target and type sniffing, keep URLs off other sites and hold to https', async () => {
    expect(await config.headers?.()).toEqual([
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value:
              "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // An invite link carries its token in the path (/invite/<token>): a
          // link followed from that page must not send it on.
          { key: 'Referrer-Policy', value: 'same-origin' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000',
          },
        ],
      },
      // The FIDE ID search (#316): no referrer at all, not even to this
      // site, from the page where an opponent's ID is typed. Next applies
      // the last matching value of a header, so this overrides the above.
      {
        source: '/players',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      // The engine binaries (ADR 0011): versioned folders, so cached for
      // good. Only the .js and .wasm directly in a version folder: its
      // licence and source note, and any other address, are not.
      {
        source: '/engine/:version/:file([^/]+\\.(?:js|wasm))',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ]);
  });
});

describe('the old addresses', () => {
  it('redirect permanently: the FIDE search to the Players tab (#434, R-309), and the Coach section’s player pages to Students (#492, R-310)', async () => {
    expect(await config.redirects?.()).toEqual([
      { source: '/fide', destination: '/players', permanent: true },
      { source: '/games/opponents', destination: '/players', permanent: true },
      {
        source: '/coach/players/:path*',
        destination: '/coach/students/:path*',
        permanent: true,
      },
    ]);
  });
});
