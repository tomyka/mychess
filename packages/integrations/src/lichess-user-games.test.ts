import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { USER_AGENT } from './http';
import { LichessUserIdError, lichessUserGames } from './lichess-user-games';
import {
  fakeFetch,
  never,
  stalledResponse,
  streamedResponse,
  type FakeFetch,
} from './test-support';

const FIXTURE = readFileSync(
  new URL('fixtures/lichess-user-games.ndjson', import.meta.url),
  'utf8',
);

const ID = 'testas';
const QUERY =
  'rated=true&perfType=blitz,rapid,classical&max=50&sort=dateDesc&pgnInJson=true&opening=true&tags=true&clocks=false&evals=false';
const GAMES_URL = `https://lichess.org/api/games/user/${ID}?${QUERY}`;

function ndjson(text: string, status = 200): Response {
  return new Response(text, {
    status,
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}

const PERFS = ['blitz', 'rapid', 'classical'];

function request(
  fetch: FakeFetch,
  extra: {
    since?: number | null;
    id?: string;
    signal?: AbortSignal;
    perfTypes?: readonly string[];
  } = {},
): ReturnType<typeof lichessUserGames> {
  return lichessUserGames({
    fetch,
    id: extra.id ?? ID,
    since: extra.since ?? null,
    max: 50,
    perfTypes: extra.perfTypes ?? PERFS,
    signal: extra.signal ?? never,
  });
}

function failing(error: Error): FakeFetch {
  return Object.assign(() => Promise.reject(error), { calls: [] });
}

describe('lichessUserGames', () => {
  it('asks for the rated blitz, rapid and classical games, newest first, as ndjson, with no token (R-284)', async () => {
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(FIXTURE) });
    await request(fetch);
    expect(fetch.calls).toHaveLength(1);
    const call = fetch.calls[0];
    expect(call?.url).toBe(GAMES_URL);
    expect(call?.init.redirect).toBe('error');
    expect(call?.init.headers).toEqual({
      Accept: 'application/x-ndjson',
      'User-Agent': USER_AGENT,
    });
  });

  it('builds the perfType query from the perfs it is given, in their order', async () => {
    const url = GAMES_URL.replace('blitz,rapid,classical', 'bullet,rapid');
    const fetch = fakeFetch({ [url]: ndjson(FIXTURE) });
    const result = await request(fetch, { perfTypes: ['bullet', 'rapid'] });
    expect(result.ok).toBe(true);
    expect(fetch.calls[0]?.url).toBe(url);
  });

  it.each([
    ['none', []],
    ['an empty one', ['blitz', '']],
    ['one with a capital', ['ultraBullet']],
    ['one with a comma', ['blitz,rapid']],
    ['one that would add a parameter', ['blitz&max=1']],
  ])(
    'throws a RangeError for perfs that are %s, asking nothing',
    async (_c, perfTypes) => {
      const fetch = fakeFetch({});
      await expect(request(fetch, { perfTypes })).rejects.toThrow(RangeError);
      expect(fetch.calls).toHaveLength(0);
    },
  );

  it('adds since, in milliseconds, when given', async () => {
    const url = `${GAMES_URL}&since=1764000000000`;
    const fetch = fakeFetch({ [url]: ndjson(FIXTURE) });
    const result = await request(fetch, { since: 1764000000000 });
    expect(result.ok).toBe(true);
    expect(fetch.calls[0]?.url).toBe(url);
  });

  it('adds since when it is zero', async () => {
    const url = `${GAMES_URL}&since=0`;
    const fetch = fakeFetch({ [url]: ndjson(FIXTURE) });
    const result = await request(fetch, { since: 0 });
    expect(result.ok).toBe(true);
  });

  it('reads the games in order, an AI side as null, the bad line counted', async () => {
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(FIXTURE) });
    const result = await request(fetch);
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.dropped).toBe(1);
    expect(
      result.value.games.map(({ id, createdAt, whiteId, blackId }) => ({
        id,
        createdAt,
        whiteId,
        blackId,
      })),
    ).toEqual([
      {
        id: 'aB3dE5gH',
        createdAt: 1764500000000,
        whiteId: 'testas',
        blackId: 'oponentas',
      },
      {
        id: 'Zy9xW8vU',
        createdAt: 1764400000000,
        whiteId: 'testas',
        blackId: null,
      },
      {
        id: 'Qw4eR6tY',
        createdAt: 1764300000000,
        whiteId: 'kitas',
        blackId: 'testas',
      },
    ]);
    const [first, , variant] = result.value.games;
    expect(first?.pgn.startsWith('[Event "Rated Blitz game"]')).toBe(true);
    expect(first).toMatchObject({
      variant: 'standard',
      perf: 'blitz',
      rated: true,
    });
    expect(variant).toMatchObject({
      variant: 'crazyhouse',
      perf: 'crazyhouse',
    });
  });

  it('lower-cases the user ids', async () => {
    const line = JSON.stringify({
      id: 'AbCdEfGh',
      rated: true,
      variant: 'standard',
      perf: 'rapid',
      createdAt: 1,
      pgn: '1. e4 *',
      players: {
        white: { user: { name: 'Testas', id: 'TESTAS' } },
        black: { user: { name: 'Kitas', id: 'Kitas' } },
      },
    });
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(`${line}\n`) });
    const result = await request(fetch);
    expect(result.ok && result.value.games[0]).toMatchObject({
      whiteId: 'testas',
      blackId: 'kitas',
    });
  });

  it('reads a last line without a line end and ignores blank lines', async () => {
    const [first] = FIXTURE.split('\n');
    const fetch = fakeFetch({
      [GAMES_URL]: ndjson(`\n${first ?? ''}\n\n${first ?? ''}`),
    });
    const result = await request(fetch);
    expect(result.ok && result.value).toMatchObject({ dropped: 0 });
    expect(result.ok && result.value.games).toHaveLength(2);
  });

  it('counts a line that is valid JSON of the wrong shape as dropped', async () => {
    const text = [
      '{"id":"x","pgn":"1. e4 *"}',
      '[1,2]',
      'null',
      '{"id":"aB3dE5gH","rated":true,"variant":"standard","perf":"blitz","createdAt":"soon","players":{"white":{},"black":{}},"pgn":"*"}',
    ].join('\n');
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(text) });
    const result = await request(fetch);
    expect(result).toEqual({ ok: true, value: { games: [], dropped: 4 } });
  });

  it('returns no games for an empty answer', async () => {
    const fetch = fakeFetch({ [GAMES_URL]: ndjson('') });
    expect(await request(fetch)).toEqual({
      ok: true,
      value: { games: [], dropped: 0 },
    });
  });

  it('reads lines split across chunks, multi-byte characters kept whole', async () => {
    const line = JSON.stringify({
      id: 'aB3dE5gH',
      rated: true,
      variant: 'standard',
      perf: 'blitz',
      createdAt: 5,
      pgn: '[White "Žygimantas"]\n\n1. e4 *',
      players: { white: {}, black: {} },
    });
    const bytes = new TextEncoder().encode(`${line}\n${line}\n`);
    const chunks = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, i) =>
      bytes.slice(i * 7, i * 7 + 7),
    );
    const fetch = fakeFetch({ [GAMES_URL]: streamedResponse(chunks) });
    const result = await request(fetch);
    expect(result.ok && result.value.dropped).toBe(0);
    expect(result.ok && result.value.games).toHaveLength(2);
    expect(result.ok && result.value.games[1]?.pgn).toContain('Žygimantas');
  });

  it('drops a line longer than the line cap', async () => {
    const huge = JSON.stringify({ id: 'aB3dE5gH', pgn: 'x'.repeat(300_000) });
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(`${huge}\n${FIXTURE}`) });
    const result = await request(fetch);
    expect(result.ok && result.value.dropped).toBe(2);
    expect(result.ok && result.value.games).toHaveLength(3);
  });

  it('refuses an unknown user as not found', async () => {
    const fetch = fakeFetch({ [GAMES_URL]: ndjson('Not found', 404) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.userNotFound' },
    });
  });

  it.each([429, 503, 500, 401])(
    'refuses a %i answer as unavailable',
    async (status) => {
      const fetch = fakeFetch({ [GAMES_URL]: ndjson('nope', status) });
      expect(await request(fetch)).toEqual({
        ok: false,
        refusal: { reason: 'lichess.unavailable' },
      });
    },
  );

  it('refuses a redirect as unavailable', async () => {
    const fetch = failing(
      new TypeError(`redirect mode is set to error: ${GAMES_URL}`),
    );
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses a network error as unavailable', async () => {
    const fetch = failing(new TypeError(`fetch failed for ${GAMES_URL}`));
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses a body over 10 MB as unavailable', async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(0x20);
    const chunks = Array.from({ length: 11 }, () => chunk);
    const fetch = fakeFetch({ [GAMES_URL]: streamedResponse(chunks) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses an aborted signal as unavailable', async () => {
    const fetch = fakeFetch({ [GAMES_URL]: ndjson(FIXTURE) });
    const signal = AbortSignal.abort(new Error(`gave up on ${GAMES_URL}`));
    expect(await request(fetch, { signal })).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
  });

  it('refuses a stream cut off by an abort, and cancels it', async () => {
    const stalled = stalledResponse();
    const fetch = fakeFetch({ [GAMES_URL]: stalled.response });
    const controller = new AbortController();
    const pending = request(fetch, { signal: controller.signal });
    controller.abort(new Error('timeout'));
    expect(await pending).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
    expect(stalled.cancelled()).toBe(true);
  });

  it.each([
    '',
    'Testas',
    '-testas',
    'a b',
    'a/b',
    'a?x=1',
    'a'.repeat(31),
    'tëstas',
  ])('throws RangeError for the id %j, without naming it', async (id) => {
    const fetch = fakeFetch({});
    const pending = request(fetch, { id });
    await expect(pending).rejects.toThrow(LichessUserIdError);
    await expect(pending).rejects.toThrow(RangeError);
    await expect(pending).rejects.toThrow(/^the Lichess user id is invalid$/);
    expect(fetch.calls).toHaveLength(0);
  });

  it.each(['a', 'a'.repeat(30), 'user_1-x', '9lives'])(
    'accepts the id %s',
    async (id) => {
      const url = `https://lichess.org/api/games/user/${id}?${QUERY}`;
      const fetch = fakeFetch({ [url]: ndjson('') });
      expect((await request(fetch, { id })).ok).toBe(true);
    },
  );

  it('builds the URL on the base URL it is given', async () => {
    const url = `http://127.0.0.1:4010/api/games/user/${ID}?${QUERY}`;
    const fetch = fakeFetch({ [url]: ndjson(FIXTURE) });
    const result = await lichessUserGames({
      fetch,
      id: ID,
      since: null,
      max: 50,
      perfTypes: PERFS,
      signal: never,
      baseUrl: 'http://127.0.0.1:4010',
    });
    expect(result.ok).toBe(true);
    expect(fetch.calls[0]?.url).toBe(url);
  });

  it.each([
    'http://lichess.org',
    'https://lichess.org/',
    'https://lichess.org/path',
    'https://user@lichess.org',
    'https://lichess.org?x=1',
    'http://127.0.0.1.evil.test',
    'http://localhost:80/x',
    'ftp://lichess.org',
    '',
  ])(
    'throws RangeError for the base URL %j, without naming it',
    async (baseUrl) => {
      const fetch = fakeFetch({});
      const pending = lichessUserGames({
        fetch,
        id: ID,
        since: null,
        max: 50,
        perfTypes: PERFS,
        signal: never,
        baseUrl,
      });
      await expect(pending).rejects.toThrow(RangeError);
      await expect(pending).rejects.not.toThrow(LichessUserIdError);
      await expect(pending).rejects.toThrow(
        /^the Lichess base URL is invalid$/,
      );
      expect(fetch.calls).toHaveLength(0);
    },
  );

  it.each([
    'https://lichess.org',
    'https://lichess.example:8443',
    'http://localhost:3000',
  ])('accepts the base URL %s', async (baseUrl) => {
    const fetch = fakeFetch({});
    await lichessUserGames({
      fetch,
      id: ID,
      since: null,
      max: 50,
      perfTypes: PERFS,
      signal: never,
      baseUrl,
    });
    expect(fetch.calls[0]?.url.startsWith(`${baseUrl}/api/games/user/`)).toBe(
      true,
    );
  });

  it('never puts the id or the URL in a refusal', async () => {
    const answers = [
      fakeFetch({ [GAMES_URL]: ndjson('x', 404) }),
      fakeFetch({ [GAMES_URL]: ndjson('x', 503) }),
      failing(new Error(`boom ${GAMES_URL}`)),
    ];
    for (const fetch of answers) {
      const text = JSON.stringify(await request(fetch));
      expect(text).not.toContain(ID);
      expect(text).not.toContain('lichess.org/api');
    }
  });
});
