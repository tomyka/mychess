/**
 * The review priority a player's real games give (R-315): their games of
 * the period counted by day, for the positions and moves the caller's
 * training holds, then weighed by chess (`weightedCounts`). Private to the
 * player (R-283): every statement is scoped to `playerId`, the session
 * account.
 */
import {
  NO_PRIORITY,
  splitMoveKey,
  weightedCounts,
  type DayCount,
  type ReviewPriority,
} from '@mychess/chess';
import { gamesSince } from '@mychess/domain';
import { and, countDistinct, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { countSchema } from './coach-queries';
import { ownedBy } from './imported-games';
import { gameDeviations, gamePositions, importedGames } from './schema';

/** The day a game counts on: the day it was played, else the day it was stored (UTC). */
const gameDay = sql<string>`coalesce(${importedGames.playedOn}, (${importedGames.createdAt} at time zone 'UTC')::date)`;

const dayRowsSchema = z.array(
  z.object({ key: z.string(), day: z.iso.date(), games: countSchema }),
);

const dayCounts = (rows: unknown): DayCount[] =>
  dayRowsSchema.parse(rows).map(({ key, day, games }) => ({
    key,
    day: new Date(`${day}T00:00:00Z`),
    games,
  }));

/** The player's games of the period, by the first day they count on. */
const inPeriod = (playerId: string, now: Date) =>
  and(
    ownedBy(playerId),
    gte(gameDay, gamesSince(now).toISOString().slice(0, 10)),
  );

/** Games of the period that reached each of `positions` on the player's move, by day. */
async function positionDays(
  db: Executor,
  playerId: string,
  positions: readonly string[],
  now: Date,
): Promise<DayCount[]> {
  return dayCounts(
    await db
      .select({
        key: gamePositions.positionKey,
        day: sql<string>`${gameDay}::text`,
        games: countDistinct(gamePositions.gameId),
      })
      .from(gamePositions)
      .innerJoin(
        importedGames,
        sql`${importedGames.id} = ${gamePositions.gameId}`,
      )
      .where(
        and(
          inPeriod(playerId, now),
          inArray(gamePositions.positionKey, [...positions]),
        ),
      )
      .groupBy(gamePositions.positionKey, gameDay),
  );
}

/** Games of the period whose mistake now (R-318) is on each of `keys`, by day. */
async function mistakeDays(
  db: Executor,
  playerId: string,
  keys: readonly string[],
  now: Date,
): Promise<DayCount[]> {
  return dayCounts(
    await db
      .select({
        key: gameDeviations.moveKey,
        day: sql<string>`${gameDay}::text`,
        games: countDistinct(gameDeviations.gameId),
      })
      .from(gameDeviations)
      .innerJoin(
        importedGames,
        sql`${importedGames.id} = ${gameDeviations.gameId}`,
      )
      .where(
        and(
          inPeriod(playerId, now),
          eq(gameDeviations.current, true),
          inArray(gameDeviations.moveKey, [...keys]),
        ),
      )
      .groupBy(gameDeviations.moveKey, gameDay),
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
    positionDays(db, playerId, positions, now),
    mistakeDays(db, playerId, moveKeys, now),
  ]);
  return {
    mistakes: weightedCounts(mistakes, now),
    frequency: weightedCounts(reached, now),
  };
}
