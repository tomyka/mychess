import { gameFingerprint, type ReadGame } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  intakeGames,
  notStoredGames,
  type GameNotStored,
  type GameToStore,
  type SideChoice,
} from './game-intake';
import {
  GAME_PGN_MAX_BYTES,
  GAMES_PER_PLAYER_MAX,
  importedGameSchema,
} from './imported-game';

const read: ReadGame = {
  game: 1,
  pgn: '[White "Rokas"]\n\n1. e4 e5 *',
  headers: {
    White: 'Rokas',
    Black: 'Ana',
    Result: '1-0',
    Date: '2024.03.15',
    Event: 'Club',
    ECO: 'C20',
    Opening: "King's Pawn Game",
  },
  moves: ['e4', 'e5'],
};

const NAMES = ['rokas'];

function intake(
  game: ReadGame,
  side: SideChoice = 'white',
  names: readonly string[] = NAMES,
): ReturnType<typeof intakeGames> {
  return intakeGames({ games: [game], side, names });
}

function onlyReady(game: ReadGame, side: SideChoice = 'white'): GameToStore {
  const [ready] = intake(game, side).ready;
  if (ready === undefined) throw new Error('expected a ready game');
  return ready;
}

const withHeaders = (headers: Record<string, string>): ReadGame => ({
  ...read,
  headers: { ...read.headers, ...headers },
});

describe('intakeGames ready game', () => {
  it('builds the stored fields from the headers, with the number and players', () => {
    const ready = onlyReady(read);
    expect(ready).toEqual({
      game: 1,
      players: { white: 'Rokas', black: 'Ana' },
      fingerprint: gameFingerprint(read),
      value: {
        source: 'pgn',
        sourceGameId: null,
        pgn: read.pgn,
        white: 'Rokas',
        black: 'Ana',
        result: '1-0',
        playedOn: '2024-03-15',
        event: 'Club',
        eco: 'C20',
        opening: "King's Pawn Game",
        side: 'white',
        played: 'otb',
        timeControl: null,
      },
    });
  });

  it("keeps the game's TimeControl tag for its speed (R-312)", () => {
    const value = (tag: string): string | null =>
      onlyReady(withHeaders({ TimeControl: tag })).value.timeControl;
    expect(value(' 600+5 ')).toBe('600+5');
    expect(value('40/7200:1800')).toBe('40/7200:1800');
    expect(value('-')).toBe('-');
    // Not a time control: the game is kept, without one.
    expect(value('ten minutes')).toBeNull();
    expect(value('1'.repeat(65))).toBeNull();
  });

  it("takes where it was played from the PGN's address (#486)", () => {
    expect(
      onlyReady(withHeaders({ Site: 'https://lichess.org/AbCd1234' })).value
        .played,
    ).toBe('online');
    expect(
      onlyReady(
        withHeaders({
          Site: 'https://lichess.org/broadcast/open/round-1/AbCd1234',
        }),
      ).value.played,
    ).toBe('otb');
  });

  it('holds what the schema accepts', () => {
    expect(importedGameSchema.safeParse(onlyReady(read).value).success).toBe(
      true,
    );
  });

  it('falls back for missing or partial headers and classifies the opening', () => {
    const { value, players } = onlyReady(
      { ...read, headers: { Date: '2024.??.??' } },
      'black',
    );
    expect(players).toEqual({ white: '?', black: '?' });
    expect(value.white).toBe('?');
    expect(value.result).toBe('*');
    expect(value.playedOn).toBeNull();
    expect(value.event).toBe('?');
    expect(value.opening).toBe("King's Pawn Game");
    expect(value.eco).toBe('C20');
  });

  it('prefers the opening tags over the classification', () => {
    const { value } = onlyReady(
      withHeaders({ ECO: 'B01', Opening: 'Scandinavian' }),
    );
    expect(value.eco).toBe('B01');
    expect(value.opening).toBe('Scandinavian');
  });

  it.each([
    ['2024.02.30', null],
    ['2024.00.00', null],
    ['2024.??.??', null],
    ['2023.02.29', null],
    ['2024.02.29', '2024-02-29'],
  ])('reads the date %s as %s and still stores the game', (date, expected) => {
    expect(onlyReady(withHeaders({ Date: date })).value.playedOn).toBe(
      expected,
    );
  });
});

describe('intakeGames side', () => {
  it('uses a chosen side whatever the names', () => {
    expect(onlyReady(read, 'black').value.side).toBe('black');
  });

  it.each([
    ['rokas', 'white'],
    ['ana', 'black'],
  ])('matches the name %s to %s for auto', (name, side) => {
    const [ready] = intake(read, 'auto', [name]).ready;
    expect(ready?.value.side).toBe(side);
  });

  it.each([
    ['no name matches', ['someone']],
    ['both names match', ['rokas', 'ana']],
  ])('refuses a game when %s for auto', (_case, names) => {
    expect(intake(read, 'auto', names)).toEqual({
      ready: [],
      refused: [
        {
          game: 1,
          players: { white: 'Rokas', black: 'Ana' },
          reason: 'game.sideUnknown',
        },
      ],
    });
  });
});

describe('intakeGames refusals', () => {
  it('refuses a game over the size cap as too long', () => {
    const big = { ...read, pgn: 'x'.repeat(GAME_PGN_MAX_BYTES + 1) };
    expect(intake(big).refused).toEqual([
      {
        game: 1,
        players: { white: 'Rokas', black: 'Ana' },
        reason: 'game.tooLong',
      },
    ]);
  });

  it.each([
    ['text with control characters', { White: 'a‮b' }],
    ['a name over 200 characters', { Event: 'e'.repeat(201) }],
  ])('refuses %s as invalid', (_case, headers) => {
    const result = intake(withHeaders(headers));
    expect(result.ready).toEqual([]);
    expect(result.refused.map((r) => r.reason)).toEqual(['game.invalid']);
  });

  it('decides each game on its own, keeping their numbers', () => {
    const second = { ...read, game: 2, headers: { White: 'X', Black: 'Y' } };
    const third = { ...read, game: 3 };
    const result = intakeGames({
      games: [read, second, third],
      side: 'auto',
      names: NAMES,
    });
    expect(result.ready.map((r) => r.game)).toEqual([1, 3]);
    expect(result.refused).toEqual([
      {
        game: 2,
        players: { white: 'X', black: 'Y' },
        reason: 'game.sideUnknown',
      },
    ]);
  });
});

describe('notStoredGames', () => {
  const ready = (game: number, white: string, black: string): GameToStore => ({
    ...onlyReady(read),
    game,
    players: { white, black },
  });

  it('is empty when every game was stored', () => {
    expect(
      notStoredGames({
        skipped: [],
        refused: [],
        ready: [ready(1, 'A', 'B')],
        leftOut: [],
      }),
    ).toEqual([]);
  });

  it('lists a skipped game by its number alone, without players', () => {
    expect(
      notStoredGames({
        skipped: [{ game: 4, reason: 'pgn.illegalMove' }],
        refused: [],
        ready: [],
        leftOut: [],
      }),
    ).toEqual([{ game: 4, players: null, reason: 'pgn.illegalMove' }]);
  });

  it('lists a game the cap left out with its players and the limit', () => {
    expect(
      notStoredGames({
        skipped: [],
        refused: [],
        ready: [ready(1, 'A', 'B'), ready(3, 'C', 'D')],
        leftOut: [3],
      }),
    ).toEqual([
      {
        game: 3,
        players: { white: 'C', black: 'D' },
        reason: 'games.limitReached',
        limit: GAMES_PER_PLAYER_MAX,
      },
    ]);
  });

  it('merges skipped, refused and left-out games in game order', () => {
    const refused: GameNotStored = {
      game: 2,
      players: { white: 'N', black: 'S' },
      reason: 'game.sideUnknown',
    };
    const listed = notStoredGames({
      skipped: [{ game: 5, reason: 'pgn.noMoves' }],
      refused: [refused],
      ready: [ready(1, 'A', 'B'), ready(4, 'E', 'F')],
      leftOut: [4, 1],
    });
    expect(listed.map((n) => [n.game, n.reason])).toEqual([
      [1, 'games.limitReached'],
      [2, 'game.sideUnknown'],
      [4, 'games.limitReached'],
      [5, 'pgn.noMoves'],
    ]);
  });
});
