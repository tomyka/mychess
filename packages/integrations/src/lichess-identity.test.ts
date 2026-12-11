import { describe, expect, it, vi } from 'vitest';
import { USER_AGENT, type Fetch } from './http';
import { lichessIdentity } from './lichess-identity';

const answering = (account: unknown, email: unknown) =>
  vi.fn<Fetch>((url) =>
    Promise.resolve(
      Response.json(url.endsWith('/api/account/email') ? email : account),
    ),
  );

const ask = (fetch: Fetch, signal = new AbortController().signal) =>
  lichessIdentity({ fetch, accessToken: 'tok', signal });

describe('lichessIdentity (R-83, #455)', () => {
  it('reads the account and its email with the token, naming the app and following no redirect', async () => {
    const fetch = answering(
      { id: 'ruta', username: 'Ruta' },
      { email: 'ruta@example.lt' },
    );
    expect(await ask(fetch)).toEqual({
      ok: true,
      value: { id: 'ruta', username: 'Ruta', email: 'ruta@example.lt' },
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://lichess.org/api/account',
      'https://lichess.org/api/account/email',
    ]);
    for (const [, init] of fetch.mock.calls) {
      expect(init.redirect).toBe('error');
      expect(init.headers).toEqual({
        Accept: 'application/json',
        Authorization: 'Bearer tok',
        'User-Agent': USER_AGENT,
      });
    }
  });

  const unavailable = { ok: false, refusal: { reason: 'lichess.unavailable' } };

  it.each([
    ['no email', { id: 'r', username: 'R' }, {}],
    ['no Lichess id', { username: 'R' }, { email: 'r@e.lt' }],
    ['an empty id', { id: '', username: 'R' }, { email: 'r@e.lt' }],
  ])('refuses an answer with %s', async (_, account, email) => {
    expect(await ask(answering(account, email))).toEqual(unavailable);
  });

  it('refuses when Lichess answers with an error', async () => {
    const failing = vi.fn<Fetch>(() =>
      Promise.resolve(new Response('no', { status: 401 })),
    );
    expect(await ask(failing)).toEqual(unavailable);
  });

  it('refuses an answer that is not JSON', async () => {
    const garbled = vi.fn<Fetch>(() =>
      Promise.resolve(new Response('<html>', { status: 200 })),
    );
    expect(await ask(garbled)).toEqual(unavailable);
  });

  it('refuses an answer larger than it reads', async () => {
    const huge = vi.fn<Fetch>(() =>
      Promise.resolve(new Response('x'.repeat(64 * 1024 + 1))),
    );
    expect(await ask(huge)).toEqual(unavailable);
  });

  it('refuses when the request fails, never passing on its error', async () => {
    const down = vi.fn<Fetch>(() =>
      Promise.reject(new Error('https://lichess.org/api/account?token=tok')),
    );
    expect(await ask(down)).toEqual(unavailable);
  });
});
