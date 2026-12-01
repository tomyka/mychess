/**
 * The import cursor (#435): per player and source, the creation time of the
 * newest game fetched. Every function is scoped to `playerId`, the session
 * account (CLAUDE.md, Q26).
 */
import type { GameSource } from '@mychess/domain';
import { and, eq, sql } from 'drizzle-orm';
import type { Executor } from './client';
import { gameSync } from './schema';

/** The cursor, or null before the first import from `source`. */
export async function readGameSync(
  db: Executor,
  playerId: string,
  source: GameSource,
): Promise<Date | null> {
  const [row] = await db
    .select({ lastGameAt: gameSync.lastGameAt })
    .from(gameSync)
    .where(
      and(eq(gameSync.playerAccountId, playerId), eq(gameSync.source, source)),
    )
    .limit(1);
  return row?.lastGameAt ?? null;
}

/** A cursor position: the newest game's creation time at a source. */
export interface GameSyncCursor {
  readonly source: GameSource;
  readonly lastGameAt: Date;
}

/** Moves the cursor forward to `lastGameAt`; an earlier time never moves it back. */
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

/** The cursor rows of one player, for the account export. */
export function gameSyncRows(
  db: Executor,
  playerId: string,
): Promise<{ source: GameSource; lastGameAt: Date }[]> {
  return db
    .select({ source: gameSync.source, lastGameAt: gameSync.lastGameAt })
    .from(gameSync)
    .where(eq(gameSync.playerAccountId, playerId))
    .orderBy(gameSync.source);
}
