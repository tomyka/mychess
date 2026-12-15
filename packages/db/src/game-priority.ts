/**
 * The review priority a player's real games give (R-315): their games of
 * the period counted by the time they were played (`played_at`, set when a
 * game is traced, #502), for the positions and moves the caller's training
 * holds, then weighed by chess (`weightedCounts`). Private to the player
 * (R-283): every statement is scoped to `playerId`, the session account.
 */
import {
  NO_PRIORITY,
  splitMoveKey,
  weightedCounts,
  type GameCount,
  type ReviewPriority,
} from '@mychess/chess';
import { gamesSince } from '@mychess/domain';
import { and, countDistinct, eq, gte, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { countSchema } from './coach-queries';
import { ownedBy } from './imported-games';
import { gameDeviations, gamePositions, importedGames } from './schema';

const countRowsSchema = z.array(
  z.object({ key: z.string(), playedAt: z.date(), games: countSchema }),
);

const gameCounts = (rows: unknown): GameCount[] => countRowsSchema.parse(rows);

/** The player's games played in the period; a game not yet traced has no time. */
const inPeriod = (playerId: string, now: Date) =>
  and(ownedBy(playerId), gte(importedGames.playedAt, gamesSince(now)));

/** Games of the period that reached each of `positions` on the player's move, by game time. */
async function positionCounts(
  db: Executor,
  playerId: string,
  positions: readonly string[],
  now: Date,
): Promise<GameCount[]> {
  return gameCounts(
    await db
      .select({
        key: gamePositions.positionKey,
        playedAt: importedGames.playedAt,
        games: countDistinct(gamePositions.gameId),
      })
      .from(gamePositions)
      .innerJoin(importedGames, eq(importedGames.id, gamePositions.gameId))
      .where(
        and(
          inPeriod(playerId, now),
          inArray(gamePositions.positionKey, [...positions]),
        ),
      )
      .groupBy(gamePositions.positionKey, importedGames.playedAt),
  );
}

/** Games of the period whose mistake now (R-318) is on each of `keys`, by game time. */
async function mistakeCounts(
  db: Executor,
  playerId: string,
  keys: readonly string[],
  now: Date,
): Promise<GameCount[]> {
  return gameCounts(
    await db
      .select({
        key: gameDeviations.moveKey,
        playedAt: importedGames.playedAt,
        games: countDistinct(gameDeviations.gameId),
      })
      .from(gameDeviations)
      .innerJoin(importedGames, eq(importedGames.id, gameDeviations.gameId))
      .where(
        and(
          inPeriod(playerId, now),
          eq(gameDeviations.current, true),
          inArray(gameDeviations.moveKey, [...keys]),
        ),
      )
      .groupBy(gameDeviations.moveKey, importedGames.playedAt),
  );
}

/**
 * What the player's games of the last twelve months say of `moveKeys`
 * (the player moves their training holds) at `now` (R-315): the weighted
 * mistakes on each, and the weighted games that reached each move's
 * position. No moves, or no games, is no priority.
 */
export async function gamePriority(
  db: Executor,
  playerId: string,
  moveKeys: readonly string[],
  now: Date,
): Promise<ReviewPriority> {
  if (moveKeys.length === 0) return NO_PRIORITY;
  const positions = [...new Set(moveKeys.map((k) => splitMoveKey(k).fromKey))];
  const [reached, mistakes] = await Promise.all([
    positionCounts(db, playerId, positions, now),
    mistakeCounts(db, playerId, moveKeys, now),
  ]);
  return {
    mistakes: weightedCounts(mistakes, now),
    frequency: weightedCounts(reached, now),
  };
}
