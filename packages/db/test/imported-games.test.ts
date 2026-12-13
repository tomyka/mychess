import { openingFamily } from '@mychess/chess';
import {
  GAME_RESULTS,
  GAMES_PER_PLAYER_MAX,
  outcomeFor,
  type GameToStore,
  type ImportedGameValue,
  type PlayerOutcome,
} from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addImportedGames,
  countImportedGames,
  deleteImportedGame,
  getImportedGame,
  listImportedGames,
  setImportedGameSide,
} from '../src/imported-games';
import { openingCounts } from '../src/game-filter';
import { accounts, importedGames } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-01T10:00:00Z');

const game = (
  n: number,
  over: Partial<ImportedGameValue> = {},
): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '1-0',
    playedOn: `2024-01-${String(n).padStart(2, '0')}`,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played: 'otb',
    timeControl: null,
    ...over,
  },
  fingerprint: `fp-${String(n)}`,
});

/** Fills a player's games up to `count` with throwaway rows, in one insert. */
async function seed(playerId: string, count: number): Promise<void> {
  await db.insert(importedGames).values(
    Array.from({ length: count }, (_, i) => ({
      playerAccountId: playerId,
      source: 'pgn' as const,
      contentHash: `seed-${playerId}-${String(i)}`,
      pgn: '1. e4 *',
      white: 'W',
      black: 'B',
      result: '*' as const,
      event: 'E',
      side: 'white' as const,
      createdAt: NOW,
    })),
  );
}

const ALL = {
  side: null,
  outcome: null,
  search: null,
  family: null,
  played: null,
  speed: null,
} as const;
const OUTCOMES: readonly PlayerOutcome[] = ['win', 'draw', 'loss', 'unknown'];

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db.insert(accounts).values({
      ...signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }),
    });
  }
});

describe('imported games repository', () => {
  it('adds games and counts a repeat as a duplicate', async () => {
    expect(await addImportedGames(db, 'p1', [game(1), game(2)], NOW)).toEqual({
      added: 2,
      duplicates: 0,
      notStored: [],
    });
    expect(await addImportedGames(db, 'p1', [game(2), game(3)], NOW)).toEqual({
      added: 1,
      duplicates: 1,
      notStored: [],
    });
    expect(await countImportedGames(db, 'p1')).toBe(3);
  });

  it("keeps two players' copies of one game apart", async () => {
    await addImportedGames(db, 'p1', [game(1)], NOW);
    expect(await addImportedGames(db, 'p2', [game(1)], NOW)).toMatchObject({
      added: 1,
    });
  });

  it('stores what fits under the cap, in order, and reports the rest', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 2);
    const five = [1, 2, 3, 4, 5].map((n) => game(n));
    expect(await addImportedGames(db, 'p1', five, NOW)).toEqual({
      added: 2,
      duplicates: 0,
      notStored: [3, 4, 5],
    });
    expect(await countImportedGames(db, 'p1')).toBe(GAMES_PER_PLAYER_MAX);
    const stored = await listImportedGames(db, 'p1', ALL, {
      offset: 0,
      limit: 5,
    });
    expect(stored.games.map((g) => g.black).toSorted()).toEqual(
      expect.arrayContaining(['Opp 1', 'Opp 2']),
    );
  });

  it('does not count a duplicate against the cap', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 2);
    await addImportedGames(db, 'p1', [game(1)], NOW);
    expect(
      await addImportedGames(db, 'p1', [game(1), game(2), game(3)], NOW),
    ).toEqual({ added: 1, duplicates: 1, notStored: [3] });
  });

  it('reports a repeat at the cap as duplicates, not as left out', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 2);
    await addImportedGames(db, 'p1', [game(1), game(2)], NOW);
    expect(await addImportedGames(db, 'p1', [game(1), game(2)], NOW)).toEqual({
      added: 0,
      duplicates: 2,
      notStored: [],
    });
  });

  it('at the cap, stored games are duplicates and new ones are left out by game number', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 2);
    await addImportedGames(db, 'p1', [game(1), game(2)], NOW);
    expect(
      await addImportedGames(
        db,
        'p1',
        [game(3), game(1), game(4), game(2)],
        NOW,
      ),
    ).toEqual({ added: 0, duplicates: 2, notStored: [3, 4] });
    expect(await countImportedGames(db, 'p1')).toBe(GAMES_PER_PLAYER_MAX);
  });

  it('with room for one, stores the first new game and leaves out the later one', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 2);
    await addImportedGames(db, 'p1', [game(2)], NOW);
    expect(
      await addImportedGames(db, 'p1', [game(1), game(2), game(3)], NOW),
    ).toEqual({ added: 1, duplicates: 1, notStored: [3] });
  });

  it.each(['white', 'black'] as const)(
    'filters by outcome as the domain reads it, for the %s side',
    async (side) => {
      const pairs = GAME_RESULTS.map((result, i) => ({ result, n: i + 1 }));
      await addImportedGames(
        db,
        'p1',
        pairs.map(({ result, n }) => game(n, { side, result })),
        NOW,
      );
      for (const outcome of OUTCOMES) {
        const found = await listImportedGames(
          db,
          'p1',
          { ...ALL, outcome },
          { offset: 0, limit: 10 },
        );
        const expected = pairs
          .filter(({ result }) => outcomeFor(result, side) === outcome)
          .map(({ result }) => result);
        expect(found.games.map((g) => g.result).toSorted()).toEqual(
          expected.toSorted(),
        );
      }
    },
  );

  it('never exceeds the cap when two uploads race', async () => {
    await seed('p1', GAMES_PER_PLAYER_MAX - 1);
    const [a, b] = await Promise.all([
      addImportedGames(db, 'p1', [game(1)], NOW),
      addImportedGames(db, 'p1', [game(2)], NOW),
    ]);
    expect(a.added + b.added).toBe(1);
    expect(await countImportedGames(db, 'p1')).toBe(GAMES_PER_PLAYER_MAX);
  });

  it('waits for the account row lock before it counts and inserts', async () => {
    const held = await client.connect();
    try {
      await held.query('begin');
      await held.query(
        `select 1 from accounts where id = 'p1' for no key update`,
      );
      let settled = false;
      const pending = addImportedGames(db, 'p1', [game(1)], NOW).finally(() => {
        settled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(settled).toBe(false);
      await held.query('commit');
      expect(await pending).toEqual({ added: 1, duplicates: 0, notStored: [] });
    } finally {
      await held.query('rollback');
      held.release();
    }
  });

  it('lists newest first with undated last, filtered by side and outcome, paged', async () => {
    await addImportedGames(
      db,
      'p1',
      [
        game(1),
        game(2, { result: '0-1' }),
        game(3, { side: 'black', result: '0-1' }),
        game(4, { playedOn: null, result: '1/2-1/2' }),
      ],
      NOW,
    );
    const page = { offset: 0, limit: 10 };
    const everything = await listImportedGames(db, 'p1', ALL, page);
    expect(everything.total).toBe(4);
    expect(everything.games.map((g) => g.black)).toEqual([
      'Opp 3',
      'Opp 2',
      'Opp 1',
      'Opp 4',
    ]);
    const asBlack = await listImportedGames(
      db,
      'p1',
      { ...ALL, side: 'black' },
      page,
    );
    expect(asBlack.games.map((g) => g.black)).toEqual(['Opp 3']);
    const wins = await listImportedGames(
      db,
      'p1',
      { ...ALL, outcome: 'win' },
      page,
    );
    expect(wins.games.map((g) => g.black)).toEqual(['Opp 3', 'Opp 1']);
    const losses = await listImportedGames(
      db,
      'p1',
      { ...ALL, outcome: 'loss' },
      page,
    );
    expect(losses.games.map((g) => g.black)).toEqual(['Opp 2']);
    const draws = await listImportedGames(
      db,
      'p1',
      { ...ALL, outcome: 'draw' },
      page,
    );
    expect(draws.games.map((g) => g.black)).toEqual(['Opp 4']);
    const second = await listImportedGames(db, 'p1', ALL, {
      offset: 1,
      limit: 2,
    });
    expect(second.games.map((g) => g.black)).toEqual(['Opp 2', 'Opp 1']);
    expect(second.total).toBe(4);
  });

  it('searches the opponent, the ECO code and the opening name, any case (#484)', async () => {
    await addImportedGames(
      db,
      'p1',
      [
        game(1, {
          black: 'Petrauskas, R.',
          eco: 'B90',
          opening: 'Sicilian Defense: Najdorf Variation',
        }),
        game(2, {
          white: 'Jankauskas, D.',
          black: 'Rokas',
          side: 'black',
          eco: 'C54',
          opening: 'Italian Game',
        }),
        game(3, { black: 'kestutis_92', eco: 'D02', opening: 'London System' }),
        game(4, { black: '100%_sure', eco: null, opening: null }),
      ],
      NOW,
    );
    const found = async (search: string): Promise<string[]> =>
      (
        await listImportedGames(
          db,
          'p1',
          { ...ALL, search },
          { offset: 0, limit: 10 },
        )
      ).games.map((g) => g.eco ?? g.black);
    expect(await found('petra')).toEqual(['B90']);
    expect(await found('JANKAUSKAS')).toEqual(['C54']);
    // The player's own name is not the opponent's.
    expect(await found('Rokas')).toEqual([]);
    expect(await found('c54')).toEqual(['C54']);
    expect(await found('najdorf')).toEqual(['B90']);
    expect(await found('%')).toEqual(['100%_sure']);
    expect(await found('_')).toEqual(['100%_sure', 'D02']);
    expect(await found('0%_')).toEqual(['100%_sure']);
    expect(
      (
        await listImportedGames(
          db,
          'p2',
          { ...ALL, search: 'petra' },
          { offset: 0, limit: 10 },
        )
      ).total,
    ).toBe(0);
  });

  it('filters by opening family as openingFamily reads it, and counts openings (#484)', async () => {
    await addImportedGames(
      db,
      'p1',
      [
        game(1, { opening: 'Sicilian Defense: Najdorf Variation' }),
        game(2, { opening: 'Sicilian Defense' }),
        game(3, { opening: 'Sicilian Defense : Dragon' }),
        game(4, { opening: 'Sicilian Defense, Alapin' }),
        game(5, { opening: 'Italian Game' }),
        game(6, { opening: 'Italian Game' }),
        game(7),
      ],
      NOW,
    );
    const page = { offset: 0, limit: 10 };
    const sicilian = await listImportedGames(
      db,
      'p1',
      { ...ALL, family: 'Sicilian Defense' },
      page,
    );
    expect(sicilian.games.map((g) => g.opening)).toEqual([
      'Sicilian Defense : Dragon',
      'Sicilian Defense',
      'Sicilian Defense: Najdorf Variation',
    ]);
    expect(sicilian.games.map((g) => openingFamily(g.opening))).toEqual(
      Array(3).fill('Sicilian Defense'),
    );
    const none = await listImportedGames(
      db,
      'p1',
      { ...ALL, family: 'Sicilian' },
      page,
    );
    expect(none.total).toBe(0);
    // The order is the database collation's; the page sorts the families itself.
    const counts = await openingCounts(db, 'p1');
    expect(
      [...counts].sort((a, b) => (a.opening < b.opening ? -1 : 1)),
    ).toEqual([
      { opening: 'Italian Game', games: 2 },
      { opening: 'Sicilian Defense', games: 1 },
      { opening: 'Sicilian Defense : Dragon', games: 1 },
      { opening: 'Sicilian Defense, Alapin', games: 1 },
      { opening: 'Sicilian Defense: Najdorf Variation', games: 1 },
    ]);
    expect(await openingCounts(db, 'p2')).toEqual([]);
  });

  it("reads, flips the side of and deletes only the player's own game", async () => {
    await addImportedGames(db, 'p1', [game(1)], NOW);
    const { games } = await listImportedGames(db, 'p1', ALL, {
      offset: 0,
      limit: 1,
    });
    const id = games[0]?.id ?? '';
    expect(await getImportedGame(db, 'p2', id)).toBeUndefined();
    expect(await setImportedGameSide(db, 'p2', id, 'black')).toBe(false);
    expect(await deleteImportedGame(db, 'p2', id)).toBe(false);
    expect((await getImportedGame(db, 'p1', id))?.pgn).toBe('1. e4 *1');
    expect(await setImportedGameSide(db, 'p1', id, 'black')).toBe(true);
    expect((await getImportedGame(db, 'p1', id))?.side).toBe('black');
    expect(await deleteImportedGame(db, 'p1', id)).toBe(true);
    expect(await getImportedGame(db, 'p1', id)).toBeUndefined();
  });

  it("returns a game's source id: the Lichess id of an import, null for an upload", async () => {
    await addImportedGames(
      db,
      'p1',
      [game(1, { source: 'lichess', sourceGameId: 'AbCd1234' }), game(2)],
      NOW,
    );
    const { games } = await listImportedGames(db, 'p1', ALL, {
      offset: 0,
      limit: 5,
    });
    const idOf = (black: string): string =>
      games.find((g) => g.black === black)?.id ?? '';
    const imported = await getImportedGame(db, 'p1', idOf('Opp 1'));
    expect(imported?.source).toBe('lichess');
    expect(imported?.sourceGameId).toBe('AbCd1234');
    const upload = await getImportedGame(db, 'p1', idOf('Opp 2'));
    expect(upload?.source).toBe('pgn');
    expect(upload?.sourceGameId).toBeNull();
  });

  it('treats a malformed id as no game', async () => {
    expect(await getImportedGame(db, 'p1', 'not-a-uuid')).toBeUndefined();
    expect(await setImportedGameSide(db, 'p1', 'not-a-uuid', 'black')).toBe(
      false,
    );
    expect(await deleteImportedGame(db, 'p1', 'not-a-uuid')).toBe(false);
  });

  it('is removed with the account', async () => {
    await addImportedGames(db, 'p1', [game(1), game(2)], NOW);
    await db.delete(accounts).where(eq(accounts.id, 'p1'));
    expect(await countImportedGames(db, 'p1')).toBe(0);
  });
});
