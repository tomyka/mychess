import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

const CSP = 'content-security-policy';

/** The policy Next renders the page with: the request header the proxy forwards. */
const forwarded = (response: Response): string | null =>
  response.headers.get(`x-middleware-request-${CSP}`);

const run = (path: string): Response =>
  proxy(new NextRequest(`https://mychess.test${path}`));

describe('proxy (#512)', () => {
  it('gives a page a fresh nonce, in the response and in the request Next renders', () => {
    const first = run('/today');
    const policy = first.headers.get(CSP) ?? '';
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    expect(nonce).toBeDefined();
    expect(policy).toContain("'strict-dynamic'");
    expect(forwarded(first)).toBe(policy);
    expect(run('/today').headers.get(CSP)).not.toBe(policy);
  });

  it('gives what is not a page the script policy, with no nonce', () => {
    for (const path of ['/api/training/results', '/sw.js', '/engine/v/x.js']) {
      const policy = run(path).headers.get(CSP) ?? '';
      expect(policy).toMatch(/^script-src 'self' 'wasm-unsafe-eval'; /);
      expect(policy).not.toContain('nonce-');
    }
  });

  it("keeps the request's own headers", () => {
    const response = proxy(
      new NextRequest('https://mychess.test/today', {
        headers: { cookie: 'theme=dark' },
      }),
    );
    expect(response.headers.get('x-middleware-request-cookie')).toBe(
      'theme=dark',
    );
  });

  it("runs for everything but Next's build output", () => {
    const [source = ''] = config.matcher;
    const matches = (path: string) => new RegExp(`^${source}$`).test(path);
    expect(matches('/today')).toBe(true);
    expect(matches('/engine/v/x.wasm')).toBe(true);
    expect(matches('/_next/static/chunks/a.js')).toBe(false);
    expect(matches('/_next/image')).toBe(false);
    expect(matches('/favicon.ico')).toBe(false);
  });
});
