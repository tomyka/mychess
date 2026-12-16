import { describe, expect, it } from 'vitest';
import { isPage, newNonce, pagePolicy, scriptPolicy } from './csp';

/** What both policies hold beside script-src (#509). */
const COMMON = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

describe('pagePolicy (#512)', () => {
  it('allows only the scripts with the nonce, and what they load, never inline ones', () => {
    expect(pagePolicy('abc=', false)).toBe(
      [
        "script-src 'self' 'nonce-abc=' 'strict-dynamic' 'wasm-unsafe-eval'",
        ...COMMON,
      ].join('; '),
    );
    const scripts = pagePolicy('abc=', true)
      .split('; ')
      .find((directive) => directive.startsWith('script-src'));
    expect(scripts).not.toContain('unsafe-inline');
  });

  it("adds 'unsafe-eval' for `next dev` only", () => {
    expect(pagePolicy('n', true)).toContain(
      "script-src 'self' 'nonce-n' 'strict-dynamic' 'wasm-unsafe-eval' 'unsafe-eval';",
    );
    expect(pagePolicy('n', false)).not.toContain(" 'unsafe-eval'");
  });
});

describe('scriptPolicy (#512)', () => {
  it('lets a worker run this site’s scripts and compile WebAssembly, nothing inline', () => {
    expect(scriptPolicy(false)).toBe(
      ["script-src 'self' 'wasm-unsafe-eval'", ...COMMON].join('; '),
    );
    expect(scriptPolicy(true)).toContain(
      "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval';",
    );
  });
});

describe('isPage', () => {
  it.each(['/', '/today', '/games/abc', '/apiary', '/engine', '/sw.js.map'])(
    '%s is a page',
    (path) => {
      expect(isPage(path)).toBe(true);
    },
  );

  it.each([
    '/api/training/results',
    '/engine/stockfish-19.0.1/stockfish-19-lite-single.js',
    '/sw.js',
  ])('%s is not', (path) => {
    expect(isPage(path)).toBe(false);
  });
});

describe('newNonce', () => {
  it('is 16 random bytes in base64, a new one each time', () => {
    const nonce = newNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(atob(nonce)).toHaveLength(16);
    expect(newNonce()).not.toBe(nonce);
  });
});
