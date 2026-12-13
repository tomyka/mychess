/**
 * My games' speed filter (R-313, #496): the list filters by the speed
 * `gameSpeed` in packages/chess reads from a game's time control and where
 * it was played, in SQL before its page, and the filter's choices are the
 * speeds the player's own games have.
 */
import { GAME_SPEEDS, gameSpeed, type GameSpeed } from '@mychess/chess';
import type { GamePlayed, GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { playerGameSpeeds } from '../src/game-filter';
import {
  addImportedGames,
  listImportedGames,
  setImportedGamePlayed,
} from '../src/imported-games';
import { accounts } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db } = useTestDatabase();

const NOW = new Date('2026-12-13T10:00:00Z');
const ALL = {
  side: null,
  outcome: null,
  search: null,
  family: null,
  played: null,
  speed: null,
} as const;
const PAGE = { offset: 0, limit: 50 };

/** A time control and where the game was played, with its speed. */
const CASES: readonly (readonly [string | null, GamePlayed, GameSpeed])[] = [
  ['60+0', 'online', 'bullet'],
  ['300+3', 'online', 'blitz'],
  ['180+2', 'otb', 'blitz'],
  ['600+5', 'otb', 'rapid'],
  [null, 'otb', 'classical'],
  ['1800+30', 'online', 'classical'],
  ['?', 'otb', 'classical'],
  [null, 'online', 'unknown'],
  ['?', 'online', 'unknown'],
  ['-', 'online', 'correspondence'],
];

const game = (
  n: number,
  timeControl: string | null,
  played: GamePlayed,
): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '*',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played,
    timeControl,
  },
  fingerprint: `fp-${String(n)}`,
});

/** The opponents the player's list shows for `filter`, A to Z, and the count. */
const opponents = async (
  player: string,
  filter: { readonly speed: GameSpeed; readonly played?: GamePlayed },
): Promise<{ names: string[]; total: number }> => {
  const { games, total } = await listImportedGames(
    db,
    player,
    { ...ALL, ...filter },
    PAGE,
  );
  return { names: games.map((g) => g.black).sort(), total };
};

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db.insert(accounts).values({
      ...signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }),
    });
  }
});

describe('the speed filter (R-313)', () => {
  it('pins the case table to gameSpeed', () => {
    for (const [tc, played, speed] of CASES) {
      expect(gameSpeed(tc, played)).toBe(speed);
    }
  });

  it('lists the games of each speed as gameSpeed reads them', async () => {
    await addImportedGames(
      db,
      'p1',
      CASES.map(([tc, played], i) => game(i, tc, played)),
      NOW,
    );
    for (const speed of GAME_SPEEDS) {
      const expected = CASES.flatMap(([, , s], i) =>
        s === speed ? [`Opp ${String(i)}`] : [],
      ).sort();
      expect(await opponents('p1', { speed })).toEqual({
        names: expected,
        total: expected.length,
      });
    }
  });

  it('combines with the other filters and counts before the page', async () => {
    await addImportedGames(
      db,
      'p1',
      [
        game(1, '300+0', 'online'),
        game(2, '300+0', 'otb'),
        game(3, '180+2', 'online'),
        game(4, '900+10', 'online'),
      ],
      NOW,
    );
    expect(await opponents('p1', { speed: 'blitz', played: 'online' })).toEqual(
      { names: ['Opp 1', 'Opp 3'], total: 2 },
    );
    const page = await listImportedGames(
      db,
      'p1',
      { ...ALL, speed: 'blitz' },
      { offset: 0, limit: 1 },
    );
    expect(page.games).toHaveLength(1);
    expect(page.total).toBe(3);
  });

  it("finds nothing for a speed none of the player's games has", async () => {
    await addImportedGames(db, 'p1', [game(1, '600+0', 'otb')], NOW);
    await addImportedGames(db, 'p2', [game(2, '60+0', 'online')], NOW);
    expect(await opponents('p1', { speed: 'bullet' })).toEqual({
      names: [],
      total: 0,
    });
    expect(await opponents('p2', { speed: 'bullet' })).toEqual({
      names: ['Opp 2'],
      total: 1,
    });
  });

  it('follows a game switched between online and over the board', async () => {
    await addImportedGames(db, 'p1', [game(1, null, 'online')], NOW);
    const id = (await listImportedGames(db, 'p1', ALL, PAGE)).games[0]?.id;
    expect((await opponents('p1', { speed: 'unknown' })).total).toBe(1);
    await setImportedGamePlayed(db, 'p1', id ?? '', 'otb');
    expect((await opponents('p1', { speed: 'unknown' })).total).toBe(0);
    expect((await opponents('p1', { speed: 'classical' })).total).toBe(1);
  });
});

describe('playerGameSpeeds (the filter choices)', () => {
  it("lists the speeds of the player's own games, in GAME_SPEEDS order", async () => {
    await addImportedGames(
      db,
      'p1',
      [
        game(1, null, 'online'),
        game(2, '600+5', 'otb'),
        game(3, '60+0', 'online'),
        game(4, '900+0', 'otb'),
      ],
      NOW,
    );
    await addImportedGames(db, 'p2', [game(5, '-', 'online')], NOW);
    expect(await playerGameSpeeds(db, 'p1')).toEqual([
      'bullet',
      'rapid',
      'unknown',
    ]);
    expect(await playerGameSpeeds(db, 'p2')).toEqual(['correspondence']);
  });

  it('is empty for a player with no games', async () => {
    expect(await playerGameSpeeds(db, 'p1')).toEqual([]);
  });
});
