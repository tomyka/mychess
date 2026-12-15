import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chesscomGames, type ChesscomGame } from './chesscom-games';
import { USER_AGENT } from './http';
import {
  fakeFetch,
  never,
  stalledResponse,
  type FakeFetch,
} from './test-support';

const fixture = (name: string): string =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

const BASE = 'https://api.chess.com/pub/player/testas/games';
const ARCHIVES = `${BASE}/archives`;
const DEC = `${BASE}/2026/12`;
const NOV = `${BASE}/2026/11`;
const DEC_2025 = `${BASE}/2025/12`;

const json = (text: string, status = 200): Response =>
  new Response(text, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** 2025-12-14, the period's first day for a press on 2026-12-14. */
const SINCE = Date.UTC(2025, 11, 14);

const everything = (): boolean => true;

function request(
  fetch: FakeFetch,
  extra: {
    since?: number;
    max?: number;
    wanted?: (game: ChesscomGame) => boolean;
    signal?: AbortSignal;
    baseUrl?: string;
  } = {},
): ReturnType<typeof chesscomGames> {
  return chesscomGames({
    fetch,
    username: 'Testas',
    since: extra.since ?? SINCE,
    max: extra.max ?? 200,
    wanted: extra.wanted ?? everything,
    signal: extra.signal ?? never,
    ...(extra.baseUrl === undefined ? {} : { baseUrl: extra.baseUrl }),
  });
}

/** Every month of the fixture answered. */
const fullArchive = (): Record<string, Response> => ({
  [ARCHIVES]: json(fixture('chesscom-archives.json')),
  [DEC]: json(fixture('chesscom-month-2026-12.json')),
  [NOV]: json(fixture('chesscom-month-2026-11.json')),
  [DEC_2025]: json('{"games":[]}'),
});

describe('chesscomGames', () => {
  it('reads the months of the period newest first, one after another, never an older one', async () => {
    const fetch = fakeFetch(fullArchive());
    const result = await request(fetch);
    expect(result.ok).toBe(true);
    expect(fetch.calls.map((call) => call.url)).toEqual([
      ARCHIVES,
      DEC,
      NOV,
      DEC_2025,
    ]);
    for (const call of fetch.calls) {
      expect(call.init.redirect).toBe('error');
      expect(call.init.headers).toEqual({
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      });
    }
  });

  it('returns every game newest first, with its fields, and counts the one that does not parse', async () => {
    const result = await request(fakeFetch(fullArchive()));
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.dropped).toBe(1);
    expect(result.value.games.map((game) => game.url)).toEqual([
      'https://www.chess.com/game/live/120000000003',
      'https://www.chess.com/game/live/120000000002',
      'https://www.chess.com/game/live/120000000001',
      'https://www.chess.com/game/live/110000000004',
      'https://www.chess.com/game/live/110000000003',
      'https://www.chess.com/game/daily/110000000002',
      'https://www.chess.com/game/live/110000000001',
    ]);
    const blitz = result.value.games[2];
    expect(blitz).toMatchObject({
      endTime: Date.parse('2026-12-01T10:08:00Z'),
      rated: true,
      rules: 'chess',
      timeClass: 'blitz',
      timeControl: '180+2',
      initialSetup: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      white: 'Testas',
      black: 'Oponentas',
    });
    expect(blitz?.pgn).toContain('[Link "https://www.chess.com/game/live/');
  });

  it('reads a game without a start position as null', async () => {
    const game = {
      url: 'https://www.chess.com/game/live/1',
      pgn: '1. e4 *',
      end_time: 1796119680,
      rated: true,
      rules: 'chess',
      time_class: 'blitz',
      time_control: '300',
      white: { username: 'Testas' },
      black: { username: 'Kitas' },
    };
    const fetch = fakeFetch({
      [ARCHIVES]: json(`{"archives":["${DEC}"]}`),
      [DEC]: json(JSON.stringify({ games: [game] })),
    });
    const result = await request(fetch);
    expect(result.ok && result.value.games[0]?.initialSetup).toBeNull();
  });

  it('keeps only the games that ended at or after since', async () => {
    const since = Date.parse('2026-12-02T10:08:00Z');
    const result = await request(fakeFetch(fullArchive()), { since });
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.games.map((game) => game.endTime)).toEqual([
      Date.parse('2026-12-03T10:08:00Z'),
      since,
    ]);
  });

  it('stops after the month that brings the wanted games to max', async () => {
    const fetch = fakeFetch(fullArchive());
    const wanted = (game: ChesscomGame): boolean => game.timeClass === 'blitz';
    const result = await request(fetch, { max: 1, wanted });
    expect(fetch.calls.map((call) => call.url)).toEqual([ARCHIVES, DEC]);
    expect(result.ok && result.value.games).toHaveLength(3);
  });

  it('reads on while the wanted games are fewer than max', async () => {
    const fetch = fakeFetch(fullArchive());
    const wanted = (game: ChesscomGame): boolean => game.timeClass === 'blitz';
    await request(fetch, { max: 2, wanted });
    expect(fetch.calls.map((call) => call.url)).toEqual([ARCHIVES, DEC, NOV]);
  });

  it('reads no month when every listed month is older than since', async () => {
    const fetch = fakeFetch(fullArchive());
    const result = await request(fetch, { since: Date.UTC(2027, 0, 1) });
    expect(result).toEqual({
      ok: true,
      value: { games: [], dropped: 0, skippedMonths: 0 },
    });
    expect(fetch.calls.map((call) => call.url)).toEqual([ARCHIVES]);
  });

  it('reads the month that holds since, but not the one before', async () => {
    const fetch = fakeFetch(fullArchive());
    await request(fetch, { since: Date.UTC(2026, 10, 30) });
    expect(fetch.calls.map((call) => call.url)).toEqual([ARCHIVES, DEC, NOV]);
  });

  it('builds the month URLs on the base URL, ignoring the host and the odd entries the list gives', async () => {
    const base = 'http://127.0.0.1:3191/pub/player/testas/games';
    const fetch = fakeFetch({
      [`${base}/archives`]: json(
        JSON.stringify({
          archives: [
            'https://evil.test/pub/player/testas/games/2026/12',
            'https://api.chess.com/pub/player/testas/games/2026/13',
            'https://api.chess.com/pub/player/testas/games/latest',
          ],
        }),
      ),
      [`${base}/2026/12`]: json('{"games":[]}'),
    });
    const result = await request(fetch, { baseUrl: 'http://127.0.0.1:3191' });
    expect(result.ok).toBe(true);
    expect(fetch.calls.map((call) => call.url)).toEqual([
      `${base}/archives`,
      `${base}/2026/12`,
    ]);
  });

  it('refuses a 404 for the archive list as not found', async () => {
    const fetch = fakeFetch({ [ARCHIVES]: json('{}', 404) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.userNotFound' },
    });
  });

  it.each([429, 500, 503])(
    'refuses a %i for a month as unavailable',
    async (status) => {
      const fetch = fakeFetch({
        ...fullArchive(),
        [NOV]: json('{}', status),
      });
      expect(await request(fetch)).toEqual({
        ok: false,
        refusal: { reason: 'chesscom.unavailable' },
      });
    },
  );

  it.each([
    ['an archive list', ARCHIVES],
    ['a month', DEC],
  ])('refuses %s of another shape as unavailable', async (_c, url) => {
    const fetch = fakeFetch({ ...fullArchive(), [url]: json('{"x":1}') });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
  });

  it('skips a month over 10 MB and counts it, reading on to the older months', async () => {
    const huge = JSON.stringify({ games: ['x'.repeat(11 * 1024 * 1024)] });
    const fetch = fakeFetch({ ...fullArchive(), [DEC]: json(huge) });
    const result = await request(fetch);
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.skippedMonths).toBe(1);
    expect(fetch.calls.map((call) => call.url)).toEqual([
      ARCHIVES,
      DEC,
      NOV,
      DEC_2025,
    ]);
    // November's games, December's left out with its month.
    expect(result.value.games.map((game) => game.url)).toEqual([
      'https://www.chess.com/game/live/110000000004',
      'https://www.chess.com/game/live/110000000003',
      'https://www.chess.com/game/daily/110000000002',
      'https://www.chess.com/game/live/110000000001',
    ]);
  });

  it('skips no month when every month fits', async () => {
    const result = await request(fakeFetch(fullArchive()));
    if (!result.ok) throw new Error(result.refusal.reason);
    expect(result.value.skippedMonths).toBe(0);
  });

  it('refuses an archive list over its cap as unavailable', async () => {
    const huge = JSON.stringify({ archives: ['x'.repeat(300 * 1024)] });
    const fetch = fakeFetch({ ...fullArchive(), [ARCHIVES]: json(huge) });
    expect(await request(fetch)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
  });

  it('refuses a request cut off by the timeout, and cancels it', async () => {
    const stalled = stalledResponse();
    const fetch = fakeFetch({ ...fullArchive(), [DEC]: stalled.response });
    const controller = new AbortController();
    const pending = request(fetch, { signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort(new Error('timeout'));
    expect(await pending).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
    expect(stalled.cancelled()).toBe(true);
  });
});
