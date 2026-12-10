/**
 * The import cursor (#435): per player and source, the creation time of the
 * newest game fetched. Every function is scoped to `playerId`, the session
 * account (CLAUDE.md, Q26).
 */
import { GAME_SOURCES, type GameSource } from '@mychess/domain';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { gameSync } from './schema';

const lastGameRowsSchema = z.array(
  z.object({ lastGameAt: z.date().nullable() }),
);

const syncedRowsSchema = z.array(z.object({ syncedAt: z.date().nullable() }));

const cursorRowsSchema = z.array(
  z.object({
    source: z.enum(GAME_SOURCES),
    lastGameAt: z.date().nullable(),
    syncedAt: z.date().nullable(),
  }),
);

const ofSource = (playerId: string, source: GameSource) =>
  and(eq(gameSync.playerAccountId, playerId), eq(gameSync.source, source));

/** The cursor, or null before the first import from `source`. */
export async function readGameSync(
  db: Executor,
  playerId: string,
  source: GameSource,
): Promise<Date | null> {
  const [row] = lastGameRowsSchema.parse(
    await db
      .select({ lastGameAt: gameSync.lastGameAt })
      .from(gameSync)
      .where(ofSource(playerId, source))
      .limit(1),
  );
  return row?.lastGameAt ?? null;
}

/** When the last successful sync from `source` ran (#484), or null before the first. */
export async function readGameSyncedAt(
  db: Executor,
  playerId: string,
  source: GameSource,
): Promise<Date | null> {
  const [row] = syncedRowsSchema.parse(
    await db
      .select({ syncedAt: gameSync.syncedAt })
      .from(gameSync)
      .where(ofSource(playerId, source))
      .limit(1),
  );
  return row?.syncedAt ?? null;
}

/**
 * Records a successful sync from `source` at `now` (#484), whether or not it
 * fetched a game; the cursor is left where it is (none before the first game).
 */
export async function markGameSynced(
  db: Executor,
  playerId: string,
  source: GameSource,
  now: Date,
): Promise<void> {
  await db
    .insert(gameSync)
    .values({
      playerAccountId: playerId,
      source,
      syncedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [gameSync.playerAccountId, gameSync.source],
      set: { syncedAt: now, updatedAt: now },
    });
}

/** A cursor position: the newest game's creation time at a source. */
export interface GameSyncCursor {
  readonly source: GameSource;
  readonly lastGameAt: Date;
}

/** A player's sync row for one source, as the account export holds it. */
export interface GameSyncRow {
  readonly source: GameSource;
  readonly lastGameAt: Date | null;
  readonly syncedAt: Date | null;
}

/**
 * Moves the cursor forward to `lastGameAt`; an earlier time never moves it
 * back (`greatest` skips a null cursor).
 */
export async function advanceGameSync(
  db: Executor,
  playerId: string,
  { source, lastGameAt }: GameSyncCursor,
  now: Date,
): Promise<void> {
  await db
    .insert(gameSync)
    .values({ playerAccountId: playerId, source, lastGameAt, updatedAt: now })
    .onConflictDoUpdate({
      target: [gameSync.playerAccountId, gameSync.source],
      set: {
        lastGameAt: sql`greatest(${gameSync.lastGameAt}, excluded.last_game_at)`,
        updatedAt: now,
      },
    });
}

/** The sync rows of one player, for the account export. */
export async function gameSyncRows(
  db: Executor,
  playerId: string,
): Promise<GameSyncRow[]> {
  return cursorRowsSchema.parse(
    await db
      .select({
        source: gameSync.source,
        lastGameAt: gameSync.lastGameAt,
        syncedAt: gameSync.syncedAt,
      })
      .from(gameSync)
      .where(eq(gameSync.playerAccountId, playerId))
      .orderBy(gameSync.source),
  );
}
