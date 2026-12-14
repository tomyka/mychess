import { gameFingerprint, readGames } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  chesscomGameAddress,
  decideChesscomBatch,
  isChesscomGameWanted,
  type ChesscomGameInput,
} from './chesscom-games';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PGN = [
  '[Event "Live Chess"]',
  '[Site "Chess.com"]',
  '[Date "2026.12.01"]',
  '[White "Rokas"]',
  '[Black "Ana"]',
  '[Result "1-0"]',
  '[TimeControl "180+2"]',
  '[Link "https://www.chess.com/game/live/123456789"]',
  '',
  '1. e4 e5 2. Nf3 Nc6 1-0',
].join('\n');

const game = (over: Partial<ChesscomGameInput> = {}): ChesscomGameInput => ({
  url: 'https://www.chess.com/game/live/123456789',
  pgn: PGN,
  endTime: 1_796_119_680_000,
  rated: true,
  rules: 'chess',
  timeControl: '180+2',
  initialSetup: START,
  white: 'Rokas',
  black: 'Ana',
  ...over,
});

const decide = (
  games: readonly ChesscomGameInput[],
  extra: { username?: string; dropped?: number; max?: number } = {},
): ReturnType<typeof decideChesscomBatch> =>
  decideChesscomBatch({
    games,
    dropped: extra.dropped ?? 0,
    username: extra.username ?? 'rokas',
    window: { max: extra.max ?? 200 },
  });

describe('isChesscomGameWanted (R-314)', () => {
  it.each([
    ['a blitz game', '180+2'],
    ['a five-minute game', '300'],
    ['a rapid game', '600'],
    ['a long rapid game Chess.com calls rapid', '1800'],
    ['a classical game', '2700+30'],
  ])('takes %s', (_case, timeControl) => {
    expect(isChesscomGameWanted(game({ timeControl }))).toBe(true);
  });

  it.each([
    ['a bullet game', game({ timeControl: '60' })],
    ['a bullet game with increment', game({ timeControl: '120+1' })],
    ['a Daily game', game({ timeControl: '1/86400' })],
    ['a game with no usable time control', game({ timeControl: '' })],
    ['an unrated game', game({ rated: false })],
    ['a Chess960 game', game({ rules: 'chess960' })],
    ['a variant game', game({ rules: 'crazyhouse' })],
    [
      'a game from a custom position',
      game({ initialSetup: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' }),
    ],
  ])('leaves out %s', (_case, input) => {
    expect(isChesscomGameWanted(input)).toBe(false);
  });

  it.each([
    ['no start position', null],
    ['an empty one', '  '],
    ['the start with other move counters', START.replace('0 1', '0 5')],
  ])('counts %s as the standard start', (_case, initialSetup) => {
    expect(isChesscomGameWanted(game({ initialSetup }))).toBe(true);
  });
});

describe('decideChesscomBatch side', () => {
  it.each([
    ['white', 'rokas', 'white'],
    ['black', 'ANA', 'black'],
  ] as const)('takes the %s side by username, without case', (_c, u, side) => {
    const result = decide([game()], { username: u });
    expect(result.ready.map((r) => r.value.side)).toEqual([side]);
  });

  it('refuses a game neither side of which is the linked username', () => {
    const result = decide([game()], { username: 'kitas' });
    expect(result.ready).toEqual([]);
    expect(result.refused).toEqual([
      {
        game: 1,
        players: { white: 'Rokas', black: 'Ana' },
        reason: 'game.sideUnknown',
      },
    ]);
  });
});

describe('decideChesscomBatch stored game', () => {
  it('stores the Chess.com source, the address as its id and the fields from the PGN', () => {
    const [ready] = decide([game()]).ready;
    expect(ready?.value).toMatchObject({
      source: 'chesscom',
      sourceGameId: 'https://www.chess.com/game/live/123456789',
      white: 'Rokas',
      black: 'Ana',
      result: '1-0',
      playedOn: '2026-12-01',
      side: 'white',
      played: 'online',
      timeControl: '180+2',
    });
    const read = readGames(PGN);
    const [first] = read.ok ? read.value.games : [];
    expect(ready?.fingerprint).toBe(
      first === undefined ? null : gameFingerprint(first),
    );
  });

  it('stores no id for a game whose address is none it would link', () => {
    const [ready] = decide([
      game({ url: 'https://evil.test/game/live/1' }),
    ]).ready;
    expect(ready?.value.sourceGameId).toBeNull();
  });
});

describe('decideChesscomBatch batch', () => {
  it('counts the games it does not want and lists them nowhere', () => {
    const result = decide([
      game({ url: 'https://www.chess.com/game/live/1' }),
      game({ url: 'https://www.chess.com/game/live/2', timeControl: '60' }),
      game({ url: 'https://www.chess.com/game/live/3', rated: false }),
    ]);
    expect(result.ready).toHaveLength(1);
    expect(result).toMatchObject({ refused: [], ignored: 2, taken: 1 });
  });

  it('takes only the newest max wanted games, the first given', () => {
    const games = [1, 2, 3].map((n) =>
      game({
        url: `https://www.chess.com/game/live/${String(n)}`,
        endTime: 10_000 - n,
      }),
    );
    const result = decide(games, { max: 2 });
    expect(result.ready.map((r) => r.value.sourceGameId)).toEqual([
      'https://www.chess.com/game/live/1',
      'https://www.chess.com/game/live/2',
    ]);
    expect(result).toMatchObject({ taken: 2, ignored: 0, atLimit: true });
  });

  it('puts the cursor at the newest end time of all, a game not wanted included', () => {
    const result = decide([
      game({ endTime: 9000, timeControl: '60' }),
      game({ endTime: 5000 }),
    ]);
    expect(result.cursor).toEqual(new Date(9000));
  });

  it('leaves the cursor alone when nothing was fetched', () => {
    expect(decide([], { dropped: 2 }).cursor).toBeNull();
  });

  it.each([
    [199, 0, false],
    [200, 0, true],
    [199, 1, true],
  ])(
    '%i wanted games and %i dropped against 200 is at the limit: %s',
    (count, dropped, hit) => {
      const games = Array.from({ length: count }, (_, i) =>
        game({ endTime: i }),
      );
      expect(decide(games, { dropped }).atLimit).toBe(hit);
    },
  );

  it('does not count the games it does not want against the limit', () => {
    const games = [game({ timeControl: '60' }), game({ timeControl: '60' })];
    expect(decide(games, { max: 2 }).atLimit).toBe(false);
  });
});

describe('chesscomGameAddress', () => {
  it.each([
    'https://www.chess.com/game/live/123456789012',
    'https://www.chess.com/game/123456789012',
  ])('is the address %s itself', (url) => {
    expect(chesscomGameAddress(url)).toBe(url);
  });

  it.each([
    '',
    'http://www.chess.com/game/live/1',
    'https://chess.com/game/live/1',
    'https://www.chess.com/game/daily/1',
    'https://www.chess.com/game/live/1?x=1',
    'https://www.chess.com/game/live/abc',
    'https://www.chess.com/game/live/1/',
    'https://www.chess.com.evil.test/game/live/1',
    'javascript:alert(1)//https://www.chess.com/game/live/1',
  ])('is none for %j', (url) => {
    expect(chesscomGameAddress(url)).toBeNull();
  });
});
