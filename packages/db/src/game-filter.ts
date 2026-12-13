/**
 * My games' filter as SQL (#434, #484): the side, the result as the
 * player's side sees it, a search over the opponent, the ECO code and the
 * opening name, the opening family, online or over the board (#486) and the
 * speed (R-313); and the opening names and the speeds a player's games
 * have, for the family and speed filters. Every query is scoped to
 * `playerId`.
 */
import {
  gameSpeed,
  SIDES,
  speedsAmong,
  type GameSpeed,
  type Side,
} from '@mychess/chess';
import {
  GAME_PLAYS,
  GAME_RESULTS,
  outcomeFor,
  type GamePlayed,
  type PlayerOutcome,
} from '@mychess/domain';
import { and, asc, count, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { importedGames } from './schema';

export interface GameFilter {
  readonly side: Side | null;
  /** The result as the player's side sees it. */
  readonly outcome: PlayerOutcome | null;
  /**
   * A part of the opponent's name, the ECO code or the opening name, any
   * case (#484); null for no search. Taken literally: `%` and `_` match
   * themselves.
   */
  readonly search: string | null;
  /**
   * An opening family (#484): the opening name before its first `:`, as
   * `openingFamily` in packages/chess reads it; null for every opening.
   */
  readonly family: string | null;
  /** Online or over the board (#486); null for both. */
  readonly played: GamePlayed | null;
  /** A speed as `gameSpeed` in packages/chess reads it (R-313); null for every speed. */
  readonly speed: GameSpeed | null;
}

const ownedBy = (playerId: string): SQL =>
  eq(importedGames.playerAccountId, playerId);

/**
 * The outcome filter as SQL over the stored result and side, derived from
 * the domain's `outcomeFor` so the two cannot drift: the (side, result)
 * pairs that give the outcome.
 */
function outcomeIs(outcome: PlayerOutcome): SQL {
  const pairs = SIDES.flatMap((side) =>
    GAME_RESULTS.filter((result) => outcomeFor(result, side) === outcome).map(
      (result) =>
        sql`(${importedGames.side} = ${side} and ${importedGames.result} = ${result})`,
    ),
  );
  return sql`(${sql.join(pairs, sql` or `)})`;
}

/** `text` as a LIKE pattern that matches it anywhere, its wildcards taken literally. */
const containing = (text: string): string =>
  `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** The other side's name: the opponent of the player's side. */
const opponent = sql`case when ${importedGames.side} = 'white' then ${importedGames.black} else ${importedGames.white} end`;

/** The search over the opponent's name, the ECO code and the opening name. */
function searchIs(search: string): SQL {
  const pattern = containing(search);
  return sql`(${opponent} ilike ${pattern} or ${importedGames.eco} ilike ${pattern} or ${importedGames.opening} ilike ${pattern})`;
}

/** The opening family as `openingFamily` reads it: the name before its first `:`, trimmed. */
const familyOf = sql`trim(split_part(${importedGames.opening}, ':', 1))`;

/** Every filter of `f` but the speed, which `gameWhere` adds. */
const filtered = (playerId: string, f: GameFilter): SQL | undefined =>
  and(
    ownedBy(playerId),
    f.side === null ? undefined : eq(importedGames.side, f.side),
    f.outcome === null ? undefined : sql`(${outcomeIs(f.outcome)})`,
    f.search === null ? undefined : searchIs(f.search),
    f.family === null ? undefined : sql`${familyOf} = ${f.family}`,
    f.played === null ? undefined : eq(importedGames.played, f.played),
  );

const timeControlRowsSchema = z.array(
  z.object({ timeControl: z.string().nullable(), played: z.enum(GAME_PLAYS) }),
);

/**
 * The distinct time controls of the player's games, each with where it was
 * played: all a game's speed depends on (`gameSpeed`). Few per player.
 */
async function timeControls(
  db: Executor,
  playerId: string,
): Promise<z.infer<typeof timeControlRowsSchema>> {
  return timeControlRowsSchema.parse(
    await db
      .selectDistinct({
        timeControl: importedGames.timeControl,
        played: importedGames.played,
      })
      .from(importedGames)
      .where(ownedBy(playerId)),
  );
}

/**
 * The speeds the player's games have, in GAME_SPEEDS order (R-313): the
 * speed filter's choices.
 */
export async function playerGameSpeeds(
  db: Executor,
  playerId: string,
): Promise<GameSpeed[]> {
  const rows = await timeControls(db, playerId);
  return speedsAmong(rows.map((r) => gameSpeed(r.timeControl, r.played)));
}

/**
 * The speed filter as SQL (R-313): the player's games whose time control
 * and place `gameSpeed` reads as `speed`. The rule stays in packages/chess:
 * the player's distinct (time control, played) pairs are read, sorted by
 * `gameSpeed` here, and the matching pairs filtered in SQL, so the list
 * still pages in SQL.
 */
async function speedIs(
  db: Executor,
  playerId: string,
  speed: GameSpeed,
): Promise<SQL> {
  const pairs = (await timeControls(db, playerId))
    .filter((r) => gameSpeed(r.timeControl, r.played) === speed)
    .map(
      (r) =>
        sql`(${importedGames.timeControl} is not distinct from ${r.timeControl} and ${importedGames.played} = ${r.played})`,
    );
  return pairs.length === 0 ? sql`false` : sql`(${sql.join(pairs, sql` or `)})`;
}

/** Every filter of `f` as SQL, the speed's too, scoped to the player. */
export async function gameWhere(
  db: Executor,
  playerId: string,
  f: GameFilter,
): Promise<SQL | undefined> {
  const speed =
    f.speed === null ? undefined : await speedIs(db, playerId, f.speed);
  return and(filtered(playerId, f), speed);
}

const openingCountRowsSchema = z.array(
  z.object({ opening: z.string(), games: z.number().int() }),
);

/**
 * How many of the player's games have each opening name (#484), for the
 * opening filter; games with no opening are left out. The caller folds the
 * names into families with `openingFamily`.
 */
export async function openingCounts(
  db: Executor,
  playerId: string,
): Promise<{ readonly opening: string; readonly games: number }[]> {
  return openingCountRowsSchema.parse(
    await db
      .select({
        opening: sql<string>`${importedGames.opening}`,
        games: count(),
      })
      .from(importedGames)
      .where(and(ownedBy(playerId), isNotNull(importedGames.opening)))
      .groupBy(importedGames.opening)
      .orderBy(asc(importedGames.opening)),
  );
}
