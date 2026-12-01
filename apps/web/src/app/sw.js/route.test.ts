import { describe, expect, it } from 'vitest';
import { GET } from './route';

describe('GET /sw.js', () => {
  it('serves a worker with a fetch handler, as JavaScript, never cached', async () => {
    const response = GET();
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    const source = await response.text();
    expect(source).toContain("addEventListener('fetch'");
    expect(source).toContain('clients.claim()');
  });
});
