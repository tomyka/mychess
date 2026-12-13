import {
  GAMES_PER_PLAYER_MAX,
  type GameToStore,
  type ImportedGameValue,
} from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportAccount } from '../src';
import {
  advanceGameSync,
  markGameSynced,
  readGameSync,
  readGameSyncedAt,
  type GameSyncCursor,
} from '../src/game-sync';
import {
  addImportedGamesWithCursor,
  countImportedGames,
} from '../src/imported-games';
import { accounts, gameSync, importedGames } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db } = useTestDatabase();

const NOW = new Date('2026-12-01T10:00:00Z');
const T1 = new Date('2026-11-01T10:00:00.123Z');
const T2 = new Date('2026-11-02T10:00:00.456Z');
const LATER = new Date('2026-12-01T12:00:00Z');

const game = (
  n: number,
  over: Partial<ImportedGameValue> = {},
): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'lichess',
    sourceGameId: `abc${String(n)}`,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '1-0',
    playedOn: '2026-11-01',
    event: 'Rated blitz',
    eco: null,
    opening: null,
    side: 'white',
    played: 'online',
    timeControl: null,
    ...over,
  },
  fingerprint: `fp-${String(n)}`,
});

const cursor = { source: 'lichess', lastGameAt: T2 } as const;

const advance = (
  playerId: string,
  source: GameSyncCursor['source'],
  lastGameAt: Date,
): Promise<void> => advanceGameSync(db, playerId, { source, lastGameAt }, NOW);

/** Fills a player's games up to `count` with throwaway rows, in one insert. */
async function seedGames(playerId: string, count: number): Promise<void> {
  const existing = await countImportedGames(db, playerId);
  await db.insert(importedGames).values(
    Array.from({ length: count }, (_, i) => ({
      playerAccountId: playerId,
      source: 'pgn' as const,
      contentHash: `seed-${playerId}-${String(existing + i)}`,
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

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db
      .insert(accounts)
      .values(signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }));
  }
});

describe('the game sync cursor', () => {
  it('reads null when there is no row', async () => {
    expect(await readGameSync(db, 'p1', 'lichess')).toBeNull();
  });

  it('reads what was advanced', async () => {
    await advance('p1', 'lichess', T1);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
  });

  it('never moves back, and moves forward', async () => {
    await advance('p1', 'lichess', T2);
    await advance('p1', 'lichess', T1);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
    const later = new Date('2026-11-03T00:00:00Z');
    await advance('p1', 'lichess', later);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(later);
  });

  it('keeps one cursor per player', async () => {
    await advance('p1', 'lichess', T1);
    await advance('p2', 'lichess', T2);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
    expect(await readGameSync(db, 'p2', 'lichess')).toEqual(T2);
  });

  it('keeps one cursor per source', async () => {
    await advance('p1', 'lichess', T1);
    expect(await readGameSync(db, 'p1', 'pgn')).toBeNull();
    await advance('p1', 'pgn', T2);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
    expect(await readGameSync(db, 'p1', 'pgn')).toEqual(T2);
  });

  it('stores the games and moves the cursor together', async () => {
    const added = await addImportedGamesWithCursor(
      db,
      'p1',
      [game(1), game(2)],
      { now: NOW, cursor },
    );
    expect(added.added).toBe(2);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
  });

  it('moves the cursor when every game was already stored', async () => {
    await addImportedGamesWithCursor(db, 'p1', [game(1)], {
      now: NOW,
      cursor: { source: 'lichess', lastGameAt: T1 },
    });
    const again = await addImportedGamesWithCursor(db, 'p1', [game(1)], {
      now: NOW,
      cursor,
    });
    expect(again).toEqual({ added: 0, duplicates: 1, notStored: [] });
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
  });

  it('does not move the cursor when the cap left a game out, and keeps it null on a first press (R-284)', async () => {
    await seedGames('p1', GAMES_PER_PLAYER_MAX - 1);
    const result = await addImportedGamesWithCursor(
      db,
      'p1',
      [game(1), game(2)],
      { now: NOW, cursor },
    );
    expect(result).toEqual({ added: 1, duplicates: 0, notStored: [2] });
    expect(await readGameSync(db, 'p1', 'lichess')).toBeNull();
  });

  it('keeps the cursor where it was when the cap left a game out (R-284)', async () => {
    await advance('p1', 'lichess', T1);
    await seedGames('p1', GAMES_PER_PLAYER_MAX);
    const result = await addImportedGamesWithCursor(db, 'p1', [game(1)], {
      now: NOW,
      cursor,
    });
    expect(result.notStored).toEqual([1]);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
  });

  it('moves the cursor when the room is exactly enough', async () => {
    await seedGames('p1', GAMES_PER_PLAYER_MAX - 2);
    const result = await addImportedGamesWithCursor(
      db,
      'p1',
      [game(1), game(2)],
      { now: NOW, cursor },
    );
    expect(result).toEqual({ added: 2, duplicates: 0, notStored: [] });
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
  });

  it('moves the cursor when a full account is offered only games it already has', async () => {
    await addImportedGamesWithCursor(db, 'p1', [game(1)], {
      now: NOW,
      cursor: { source: 'lichess', lastGameAt: T1 },
    });
    await seedGames('p1', GAMES_PER_PLAYER_MAX - 1);
    const again = await addImportedGamesWithCursor(db, 'p1', [game(1)], {
      now: NOW,
      cursor,
    });
    expect(again).toEqual({ added: 0, duplicates: 1, notStored: [] });
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
  });

  it('rolls the cursor back when a game fails to insert', async () => {
    await advance('p1', 'lichess', T1);
    // An empty name breaks the imported_games_text_check constraint.
    const bad = game(2, { white: '' });
    await expect(
      addImportedGamesWithCursor(db, 'p1', [game(1), bad], {
        now: NOW,
        cursor,
      }),
    ).rejects.toThrow();
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
    expect(
      await db
        .select()
        .from(importedGames)
        .where(eq(importedGames.playerAccountId, 'p1')),
    ).toEqual([]);
  });

  it('is removed with the account', async () => {
    await advance('p1', 'lichess', T1);
    await db.delete(accounts).where(eq(accounts.id, 'p1'));
    expect(await db.select().from(gameSync)).toEqual([]);
  });

  it('is listed in the account export, and an empty list without one', async () => {
    expect((await exportAccount(db, 'p1', NOW))?.gameSync).toEqual([]);
    await advance('p1', 'lichess', T1);
    await advance('p2', 'lichess', T2);
    expect((await exportAccount(db, 'p1', NOW))?.gameSync).toEqual([
      { source: 'lichess', lastGameAt: T1.toISOString(), syncedAt: null },
    ]);
    await markGameSynced(db, 'p1', 'lichess', LATER);
    expect((await exportAccount(db, 'p1', NOW))?.gameSync).toEqual([
      {
        source: 'lichess',
        lastGameAt: T1.toISOString(),
        syncedAt: LATER.toISOString(),
      },
    ]);
  });
});

describe('the last sync time (#484)', () => {
  it('reads null before any sync', async () => {
    expect(await readGameSyncedAt(db, 'p1', 'lichess')).toBeNull();
  });

  it('records a first sync that fetched nothing, with no cursor', async () => {
    await markGameSynced(db, 'p1', 'lichess', NOW);
    expect(await readGameSyncedAt(db, 'p1', 'lichess')).toEqual(NOW);
    expect(await readGameSync(db, 'p1', 'lichess')).toBeNull();
    expect((await exportAccount(db, 'p1', NOW))?.gameSync).toEqual([
      { source: 'lichess', lastGameAt: null, syncedAt: NOW.toISOString() },
    ]);
  });

  it('moves to the latest sync and leaves the cursor where it is', async () => {
    await advance('p1', 'lichess', T1);
    await markGameSynced(db, 'p1', 'lichess', NOW);
    await markGameSynced(db, 'p1', 'lichess', LATER);
    expect(await readGameSyncedAt(db, 'p1', 'lichess')).toEqual(LATER);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T1);
  });

  it('lets a cursor start after a sync that fetched nothing', async () => {
    await markGameSynced(db, 'p1', 'lichess', NOW);
    await advance('p1', 'lichess', T2);
    expect(await readGameSync(db, 'p1', 'lichess')).toEqual(T2);
    expect(await readGameSyncedAt(db, 'p1', 'lichess')).toEqual(NOW);
  });

  it('is kept per player and per source', async () => {
    await markGameSynced(db, 'p1', 'lichess', NOW);
    await markGameSynced(db, 'p2', 'lichess', LATER);
    expect(await readGameSyncedAt(db, 'p1', 'lichess')).toEqual(NOW);
    expect(await readGameSyncedAt(db, 'p1', 'pgn')).toBeNull();
    expect(await readGameSyncedAt(db, 'p2', 'lichess')).toEqual(LATER);
  });
});
