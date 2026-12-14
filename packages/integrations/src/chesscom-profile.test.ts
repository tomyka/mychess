import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ChesscomUsernameError } from './chesscom-api';
import { chesscomProfile } from './chesscom-profile';
import { USER_AGENT } from './http';
import { fakeFetch, never, type FakeFetch } from './test-support';

const FIXTURE = readFileSync(
  new URL('fixtures/chesscom-profile.json', import.meta.url),
  'utf8',
);

const URL_OF = 'https://api.chess.com/pub/player/testas';

const json = (text: string, status = 200): Response =>
  new Response(text, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function request(
  fetch: FakeFetch,
  extra: { username?: string; baseUrl?: string; signal?: AbortSignal } = {},
): ReturnType<typeof chesscomProfile> {
  return chesscomProfile({
    fetch,
    username: extra.username ?? 'Testas',
    signal: extra.signal ?? never,
    ...(extra.baseUrl === undefined ? {} : { baseUrl: extra.baseUrl }),
  });
}

describe('chesscomProfile', () => {
  it('reads the username, the Location and the player id, asking in lower case with the app User-Agent', async () => {
    const fetch = fakeFetch({ [URL_OF]: json(FIXTURE) });
    expect(await request(fetch)).toEqual({
      ok: true,
      value: {
        username: 'Testas',
        location: 'Vilnius mychess-ab3cd5ef',
        playerId: 123456789,
      },
    });
    expect(fetch.calls).toHaveLength(1);
    expect(fetch.calls[0]?.init.redirect).toBe('error');
    expect(fetch.calls[0]?.init.headers).toEqual({
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    });
  });

  it('reads a profile without a Location as null', async () => {
    const fetch = fakeFetch({
      [URL_OF]: json('{"username":"Testas","player_id":5}'),
    });
    expect(await request(fetch)).toEqual({
      ok: true,
      value: { username: 'Testas', location: null, playerId: 5 },
    });
  });

  it('refuses a 404 as not found', async () => {
    const fetch = fakeFetch({ [URL_OF]: json('{"code":0}', 404) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.userNotFound' },
    });
  });

  it.each([429, 500, 503, 410])(
    'refuses a %i as unavailable',
    async (status) => {
      const fetch = fakeFetch({ [URL_OF]: json('{}', status) });
      expect(await request(fetch)).toEqual({
        ok: false,
        refusal: { reason: 'chesscom.unavailable' },
      });
    },
  );

  it.each([
    ['not JSON', 'oops'],
    ['another shape', '{"username":"Testas"}'],
    ['null', 'null'],
  ])('refuses an answer that is %s as unavailable', async (_c, text) => {
    const fetch = fakeFetch({ [URL_OF]: json(text) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
  });

  it('refuses a network error as unavailable, naming no URL', async () => {
    const fetch = Object.assign(
      () => Promise.reject(new TypeError(`fetch failed for ${URL_OF}`)),
      { calls: [] },
    );
    const result = await request(fetch);
    expect(result).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
    expect(JSON.stringify(result)).not.toContain('testas');
  });

  it('refuses a profile over the byte cap as unavailable', async () => {
    const big = JSON.stringify({
      username: 'Testas',
      player_id: 1,
      name: 'x'.repeat(70 * 1024),
    });
    const fetch = fakeFetch({ [URL_OF]: json(big) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
  });

  it('refuses an aborted request as unavailable', async () => {
    const fetch = fakeFetch({ [URL_OF]: json(FIXTURE) });
    const result = await request(fetch, { signal: AbortSignal.abort() });
    expect(result).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
  });

  it('asks the base URL it is given', async () => {
    const url = 'http://127.0.0.1:3191/pub/player/testas';
    const fetch = fakeFetch({ [url]: json(FIXTURE) });
    const result = await request(fetch, { baseUrl: 'http://127.0.0.1:3191' });
    expect(result.ok).toBe(true);
  });

  it.each(['', 'a b', 'a/b', 'a?x=1', 'tëstas', 'a'.repeat(51)])(
    'throws for the username %j, asking nothing and naming none',
    async (username) => {
      const fetch = fakeFetch({});
      const pending = request(fetch, { username });
      await expect(pending).rejects.toThrow(ChesscomUsernameError);
      await expect(pending).rejects.toThrow(
        /^the Chess.com username is invalid$/,
      );
      expect(fetch.calls).toHaveLength(0);
    },
  );

  it.each(['https://api.chess.com/', 'http://api.chess.com', 'ftp://x'])(
    'throws a RangeError for the base URL %j',
    async (baseUrl) => {
      const fetch = fakeFetch({});
      const pending = request(fetch, { baseUrl });
      await expect(pending).rejects.toThrow(RangeError);
      await expect(pending).rejects.not.toThrow(ChesscomUsernameError);
      expect(fetch.calls).toHaveLength(0);
    },
  );
});
