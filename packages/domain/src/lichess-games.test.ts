import { gameFingerprint, readGames, type ReadGame } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { intakeGames } from './game-intake';
import { GAME_PGN_MAX_BYTES } from './imported-game';
import {
  decideLichessBatch,
  LICHESS_IMPORTED_PERFS,
  lichessGameAddress,
  lichessImportWindow,
  type LichessGameInput,
} from './lichess-games';

const PGN = [
  '[Event "Rated blitz game"]',
  '[Site "https://lichess.org/abcd1234"]',
  '[Date "2024.03.15"]',
  '[White "Rokas"]',
  '[Black "Ana"]',
  '[Result "1-0"]',
  '[TimeControl "300+3"]',
  '',
  '1. e4 e5 2. Nf3 Nc6 1-0',
].join('\n');

const game = (over: Partial<LichessGameInput> = {}): LichessGameInput => ({
  id: 'abcd1234',
  pgn: PGN,
  createdAt: 1_710_500_000_000,
  whiteId: 'rokas',
  blackId: 'ana',
  variant: 'standard',
  perf: 'blitz',
  rated: true,
  ...over,
});

const decide = (
  games: readonly LichessGameInput[],
  extra: { username?: string; dropped?: number; max?: number } = {},
): ReturnType<typeof decideLichessBatch> =>
  decideLichessBatch({
    games,
    dropped: extra.dropped ?? 0,
    username: extra.username ?? 'rokas',
    window: { max: extra.max ?? 200 },
  });

describe('LICHESS_IMPORTED_PERFS', () => {
  it('is blitz, rapid and classical', () => {
    expect(LICHESS_IMPORTED_PERFS).toEqual(['blitz', 'rapid', 'classical']);
  });
});

describe('decideLichessBatch side', () => {
  it.each([
    ['white', 'rokas', 'white'],
    ['black', 'ana', 'black'],
  ] as const)('takes the %s side by id', (_case, username, side) => {
    const result = decide([game()], { username });
    expect(result.refused).toEqual([]);
    expect(result.ready.map((r) => r.value.side)).toEqual([side]);
  });

  it.each([
    ['neither id matches', game({ whiteId: 'x', blackId: 'y' })],
    ['both ids match', game({ whiteId: 'rokas', blackId: 'rokas' })],
    [
      'a side has no id and the other does not match',
      game({ whiteId: null, blackId: 'y' }),
    ],
  ])('refuses the game when %s', (_case, input) => {
    const result = decide([input]);
    expect(result.ready).toEqual([]);
    expect(result.refused).toEqual([
      {
        game: 1,
        players: { white: 'Rokas', black: 'Ana' },
        reason: 'game.sideUnknown',
      },
    ]);
  });

  it('takes the side whose id matches when the other side has no id', () => {
    const result = decide([game({ whiteId: null })], { username: 'ana' });
    expect(result.ready.map((r) => r.value.side)).toEqual(['black']);
  });
});

describe('decideLichessBatch stored game', () => {
  it('stores the Lichess source and id with the fields read from the PGN', () => {
    const [ready] = decide([game()]).ready;
    expect(ready?.value).toMatchObject({
      source: 'lichess',
      sourceGameId: 'abcd1234',
      pgn: PGN,
      white: 'Rokas',
      black: 'Ana',
      result: '1-0',
      playedOn: '2024-03-15',
      side: 'white',
      // A synced game was played online (#486).
      played: 'online',
      // Its TimeControl tag, for its speed (R-312).
      timeControl: '300+3',
    });
    expect(ready?.players).toEqual({ white: 'Rokas', black: 'Ana' });
  });

  it('gives the same fingerprint as the same game uploaded as a PGN', () => {
    // Intended: the same game must not be stored twice, whichever way it came.
    const games = uploadedGames(PGN);
    const [uploaded] = intakeGames({
      games,
      side: 'white',
      names: ['rokas'],
    }).ready;
    const [imported] = decide([game()]).ready;
    expect(imported?.fingerprint).toBe(uploaded?.fingerprint);
    expect(imported?.fingerprint).toBe(
      games[0] === undefined ? null : gameFingerprint(games[0]),
    );
  });

  it('numbers the games kept by their place among the kept', () => {
    const result = decide([
      game({ id: 'g1' }),
      game({ id: 'g2', whiteId: 'x', blackId: 'y' }),
      game({ id: 'g3' }),
    ]);
    expect(result.ready.map((r) => [r.game, r.value.sourceGameId])).toEqual([
      [1, 'g1'],
      [3, 'g3'],
    ]);
    expect(result.refused.map((r) => r.game)).toEqual([2]);
  });

  it('lists a game with an illegal move with the chess reason, without players', () => {
    const bad = game({ pgn: PGN.replace('2. Nf3', '2. Ke4') });
    const result = decide([game(), bad]);
    expect(result.ready.map((r) => r.game)).toEqual([1]);
    expect(result.refused).toEqual([
      { game: 2, players: null, reason: 'pgn.illegalMove' },
    ]);
  });

  it('lists a PGN with no game as unreadable', () => {
    const result = decide([game({ pgn: '' })]);
    expect(result.refused).toEqual([
      { game: 1, players: null, reason: 'pgn.unreadable' },
    ]);
  });

  it('refuses invalid fields as game.invalid', () => {
    const result = decide([game({ pgn: PGN.replace('Rokas', 'a‮b') })]);
    expect(result.ready).toEqual([]);
    expect(result.refused.map((r) => [r.game, r.reason])).toEqual([
      [1, 'game.invalid'],
    ]);
  });

  it('refuses a PGN over 64 KiB as game.tooLong', () => {
    const long = PGN.replace(
      '1. e4',
      `1. e4 {${'x'.repeat(GAME_PGN_MAX_BYTES)}}`,
    );
    const result = decide([game({ pgn: long })]);
    expect(result.refused.map((r) => r.reason)).toEqual(['game.tooLong']);
  });
});

function uploadedGames(pgn: string): readonly ReadGame[] {
  const read = readGames(pgn);
  if (!read.ok) throw new Error('expected games');
  return [...read.value.games];
}

describe('decideLichessBatch allow-list', () => {
  it.each([
    ['blitz', game({ perf: 'blitz' })],
    ['rapid', game({ perf: 'rapid' })],
    ['classical', game({ perf: 'classical' })],
  ])('keeps a %s game (R-284)', (_case, input) => {
    const result = decide([input]);
    expect(result.ready).toHaveLength(1);
    expect(result.ignored).toBe(0);
  });

  it.each([
    ['a variant game', game({ variant: 'chess960' })],
    ['an unrated game', game({ rated: false })],
    ['a bullet game', game({ perf: 'bullet' })],
    ['an ultraBullet game', game({ perf: 'ultraBullet' })],
    ['a correspondence game', game({ perf: 'correspondence' })],
    ['a game of a perf not known', game({ perf: 'crazyhouse' })],
  ])('ignores and counts %s, listing it nowhere (R-284)', (_case, input) => {
    const result = decide([input]);
    expect(result).toMatchObject({ ready: [], refused: [], ignored: 1 });
  });

  it('keeps the order of what it keeps and counts only what it drops', () => {
    const result = decide([
      game({ id: 'a' }),
      game({ id: 'b', perf: 'bullet' }),
      game({ id: 'c', perf: 'rapid' }),
      game({ id: 'd', rated: false }),
    ]);
    expect(result.ready.map((r) => r.value.sourceGameId)).toEqual(['a', 'c']);
    expect(result.ignored).toBe(2);
  });

  it('numbers games by their place among the kept, not among the fetched', () => {
    const result = decide([
      game({ id: 'a', perf: 'bullet' }),
      game({ id: 'b', whiteId: 'x', blackId: 'y' }),
    ]);
    expect(result.refused.map((r) => r.game)).toEqual([1]);
  });
});

describe('decideLichessBatch cursor', () => {
  it('is the newest creation time of the games, whatever their order', () => {
    const result = decide([
      game({ createdAt: 3000 }),
      game({ createdAt: 9000 }),
      game({ createdAt: 1000 }),
    ]);
    expect(result.cursor).toEqual(new Date(9000));
  });

  it('counts an ignored game that is the newest', () => {
    const result = decide([
      game({ createdAt: 9000, perf: 'bullet' }),
      game({ createdAt: 1000 }),
    ]);
    expect(result.cursor).toEqual(new Date(9000));
    expect(result.ready).toHaveLength(1);
  });

  it('is the one game time for one game, zero included', () => {
    expect(decide([game({ createdAt: 0 })]).cursor).toEqual(new Date(0));
  });

  it('moves when every game fetched is ignored', () => {
    const result = decide([game({ createdAt: 7000, perf: 'bullet' })]);
    expect(result).toMatchObject({ ready: [], cursor: new Date(7000) });
  });

  it('is none when nothing was fetched, which leaves the cursor alone', () => {
    expect(decide([]).cursor).toBeNull();
  });

  it('is none when only lines that did not parse came back', () => {
    expect(decide([], { dropped: 3 }).cursor).toBeNull();
  });
});

describe('decideLichessBatch atLimit', () => {
  it.each([
    [199, 0, 200, false],
    [200, 0, 200, true],
    [201, 0, 200, true],
    [199, 1, 200, true],
    [198, 1, 200, false],
    [0, 0, 1000, false],
    [0, 1000, 1000, true],
  ])(
    '%i games and %i dropped lines against %i is at the limit: %s',
    (count, dropped, max, hit) => {
      const games = Array.from({ length: count }, (_, i) =>
        game({ id: `g${String(i)}`, createdAt: i }),
      );
      expect(decide(games, { dropped, max }).atLimit).toBe(hit);
    },
  );

  it('counts the ignored games among those Lichess sent', () => {
    const games = [game({ perf: 'bullet' }), game({ perf: 'bullet' })];
    expect(decide(games, { max: 2 }).atLimit).toBe(true);
  });
});

describe('lichessImportWindow (R-284, R-296)', () => {
  const NOW = new Date('2026-12-03T09:00:00Z');
  const FLOOR = Date.parse('2025-12-03T09:00:00Z');

  it('takes the last two hundred games of the last twelve months the first time (R-284, R-296)', () => {
    expect(lichessImportWindow(null, NOW)).toEqual({ since: FLOOR, max: 200 });
  });

  it('takes up to a thousand games after a recent cursor later (R-284)', () => {
    const cursor = Date.parse('2026-11-20T10:00:00Z');
    expect(lichessImportWindow(new Date(cursor), NOW)).toEqual({
      since: cursor + 1,
      max: 1000,
    });
  });

  it('passes over a cursor older than twelve months', () => {
    expect(lichessImportWindow(new Date(0), NOW)).toEqual({
      since: FLOOR,
      max: 1000,
    });
    expect(lichessImportWindow(new Date(FLOOR - 1), NOW).since).toBe(FLOOR);
  });

  it('keeps a cursor exactly at the floor, one millisecond on', () => {
    expect(lichessImportWindow(new Date(FLOOR), NOW).since).toBe(FLOOR + 1);
  });
});

describe('lichessGameAddress', () => {
  it('is the Lichess address of a game id (R-284)', () => {
    expect(lichessGameAddress('abcd1234')).toBe('https://lichess.org/abcd1234');
  });

  it.each(['', 'a b', 'a?x=1', 'a#b', 'a.b', "a'b", '../x', 'a\nb'])(
    'is none for the id %j, which no link may carry',
    (id) => {
      expect(lichessGameAddress(id)).toBeNull();
    },
  );
});
