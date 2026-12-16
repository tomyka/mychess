import { GAME_SPEEDS } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  ALL_GAMES,
  addGamesPath,
  GAMES_PARAMS,
  GAMES_SEARCH_MAX,
  gamePath,
  gamesListPath,
  readAddGamesFrom,
  readGamesQuery,
} from './games';
import { ROUTES } from './paths';

describe('games routes (#434)', () => {
  it('names the Games tab and its import page', () => {
    expect(ROUTES.games).toBe('/games');
    expect(ROUTES.gamesImport).toBe('/games/import');
  });

  it('names the Players tab, its own top-level page (R-309)', () => {
    expect(ROUTES.players).toBe('/players');
  });

  it('gamePath is /games/ followed by the id as one path segment', () => {
    expect(gamePath('abc-1')).toBe('/games/abc-1');
    expect(gamePath('a/b?c')).toBe('/games/a%2Fb%3Fc');
  });
});

describe('readGamesQuery', () => {
  it('defaults to no filter, no search, the first page', () => {
    expect(readGamesQuery({})).toEqual(ALL_GAMES);
    expect(ALL_GAMES).toEqual({
      side: null,
      outcome: null,
      q: null,
      opening: null,
      played: null,
      speed: null,
      page: 1,
    });
  });

  it('reads the side, the result, the search, the opening, the speed and the page', () => {
    expect(
      readGamesQuery({
        side: 'black',
        result: 'loss',
        q: ' najdorf ',
        opening: 'Sicilian Defense',
        played: 'online',
        speed: 'blitz',
        page: '3',
      }),
    ).toEqual({
      side: 'black',
      outcome: 'loss',
      q: 'najdorf',
      opening: 'Sicilian Defense',
      played: 'online',
      speed: 'blitz',
      page: 3,
    });
  });

  it.each(GAME_SPEEDS)('reads the speed %s (R-313)', (speed) => {
    expect(readGamesQuery({ speed }).speed).toBe(speed);
  });

  it('takes the first of a repeated param', () => {
    expect(
      readGamesQuery({
        side: ['white', 'black'],
        result: ['draw', 'win'],
        q: ['a', 'b'],
        opening: ['Italian Game', 'x'],
        played: ['otb', 'online'],
        speed: ['rapid', 'bullet'],
        page: ['2', '5'],
      }),
    ).toEqual({
      side: 'white',
      outcome: 'draw',
      q: 'a',
      opening: 'Italian Game',
      played: 'otb',
      speed: 'rapid',
      page: 2,
    });
  });

  it('takes a search of the longest length and drops a longer one', () => {
    const longest = 'a'.repeat(GAMES_SEARCH_MAX);
    expect(readGamesQuery({ q: longest }).q).toBe(longest);
    expect(readGamesQuery({ q: `${longest}a` }).q).toBeNull();
  });

  it.each([
    [{ side: 'green' }],
    [{ result: 'won' }],
    [{ page: '0' }],
    [{ page: '201' }],
    [{ page: '2.5' }],
    [{ page: 'x' }],
    [{ q: '' }],
    [{ q: '   ' }],
    [{ opening: ' ' }],
    [{ opening: 'x'.repeat(201) }],
    [{ played: 'broadcast' }],
    [{ speed: 'hyper' }],
    [{ speed: 'Blitz' }],
  ])('falls back on a bad value (%j)', (params) => {
    expect(readGamesQuery(params)).toEqual(ALL_GAMES);
  });
});

describe('gamesListPath', () => {
  it('leaves the defaults out', () => {
    expect(gamesListPath(ALL_GAMES)).toBe('/games');
  });

  it('builds each filter', () => {
    expect(gamesListPath({ ...ALL_GAMES, side: 'white' })).toBe(
      '/games?side=white',
    );
    expect(gamesListPath({ ...ALL_GAMES, outcome: 'draw' })).toBe(
      '/games?result=draw',
    );
    expect(gamesListPath({ ...ALL_GAMES, page: 4 })).toBe('/games?page=4');
    expect(gamesListPath({ ...ALL_GAMES, played: 'otb' })).toBe(
      '/games?played=otb',
    );
    expect(gamesListPath({ ...ALL_GAMES, speed: 'classical' })).toBe(
      '/games?speed=classical',
    );
    expect(gamesListPath({ ...ALL_GAMES, q: 'B90' })).toBe('/games?q=B90');
    expect(gamesListPath({ ...ALL_GAMES, opening: 'Italian Game' })).toBe(
      '/games?opening=Italian+Game',
    );
    expect(
      gamesListPath({ ...ALL_GAMES, side: 'black', outcome: 'win', page: 2 }),
    ).toBe('/games?side=black&result=win&page=2');
  });

  it('names the params the forms send', () => {
    expect(GAMES_PARAMS).toEqual({
      q: 'q',
      side: 'side',
      outcome: 'result',
      opening: 'opening',
      played: 'played',
      speed: 'speed',
    });
  });

  it('round-trips through readGamesQuery', () => {
    const q = {
      side: 'black',
      outcome: 'loss',
      q: '100% & more',
      opening: 'Sicilian Defense',
      played: 'online',
      speed: 'correspondence',
      page: 7,
    } as const;
    const params = new URL(gamesListPath(q), 'http://localhost').searchParams;
    expect(readGamesQuery(Object.fromEntries(params))).toEqual(q);
  });
});

describe('addGamesPath and readAddGamesFrom (#484)', () => {
  it('names the field to focus, and reads it back', () => {
    expect(addGamesPath('file')).toBe('/games/import?from=file');
    expect(addGamesPath('paste')).toBe('/games/import?from=paste');
    expect(readAddGamesFrom({ from: 'paste' })).toBe('paste');
    expect(readAddGamesFrom({ from: ['file', 'paste'] })).toBe('file');
  });

  it.each([[{}], [{ from: 'lichess' }], [{ from: '' }]])(
    'reads no field for %j',
    (params) => {
      expect(readAddGamesFrom(params)).toBeNull();
    },
  );
});
