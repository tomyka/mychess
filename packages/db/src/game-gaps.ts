/**
 * A repertoire's gaps from the player's own games (R-323): their traced
 * Imported games of the repertoire's side from the last twelve months
 * (R-296), with each game's mistake now (R-318), checked by chess
 * `gameGaps`. Computed on read; nothing is stored. Imported games are
 * private (R-283): every statement is scoped to `playerId`, the session
 * account, and the caller shows the gaps to that player only.
 */
import {
  gameGaps,
  parseMoveKey,
  type GameGap,
  type GapGame,
  type GapMistake,
  type RepertoireGraph,
  type Side,
} from '@mychess/chess';
import { gamesSince } from '@mychess/domain';
import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  gte,
  isNotNull,
  max,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { tracesOf } from './game-training';
import { ownedBy } from './imported-games';
import { gameDeviations, importedGames } from './schema';

const gameRowsSchema = z.array(z.object({ id: z.uuid(), playedAt: z.date() }));

const mistakeRowsSchema = z.array(
  z.object({ gameId: z.uuid(), moveKey: z.string(), playedSan: z.string() }),
);

/** The player's traced games of `side` played since twelve months before `now`. */
const gapGamesOf = (playerId: string, side: Side, now: Date): SQL | undefined =>
  and(
    ownedBy(playerId),
    eq(importedGames.side, side),
    isNotNull(importedGames.tracedAt),
    gte(importedGames.playedAt, gamesSince(now)),
  );

/** Each game's mistake now (R-318), by game: one position and the move played. */
async function mistakesOf(
  db: Executor,
  where: SQL | undefined,
): Promise<Map<string, GapMistake>> {
  const rows = mistakeRowsSchema.parse(
    await db
      .select({
        gameId: gameDeviations.gameId,
        moveKey: gameDeviations.moveKey,
        playedSan: gameDeviations.playedSan,
      })
      .from(gameDeviations)
      .innerJoin(importedGames, eq(importedGames.id, gameDeviations.gameId))
      .where(and(where, eq(gameDeviations.current, true))),
  );
  const mistakes = new Map<string, GapMistake>();
  for (const { gameId, moveKey, playedSan } of rows) {
    const parts = parseMoveKey(moveKey);
    if (parts !== null)
      mistakes.set(gameId, { fromKey: parts.fromKey, played: playedSan });
  }
  return mistakes;
}

/** The games the gaps read, with their traces and mistakes. */
async function gapGames(
  db: Executor,
  where: SQL | undefined,
): Promise<GapGame[]> {
  const games = gameRowsSchema.parse(
    await db
      .select({ id: importedGames.id, playedAt: importedGames.playedAt })
      .from(importedGames)
      .where(where)
      .orderBy(asc(importedGames.playedAt), asc(importedGames.id)),
  );
  if (games.length === 0) return [];
  const [traces, mistakes] = await Promise.all([
    tracesOf(db, where),
    mistakesOf(db, where),
  ]);
  return games.map((game) => ({
    ...game,
    trace: traces.get(game.id) ?? [],
    mistake: mistakes.get(game.id) ?? null,
  }));
}

/**
 * The gaps of the repertoire `graph` from the games of player `playerId`
 * at `now`, ranked: most games first, then the most recent (R-323). Only
 * games already traced count; the game sync traces them on Today, an upload
 * and an account import.
 */
export async function ownGameGaps(
  db: Executor,
  playerId: string,
  graph: RepertoireGraph,
  now: Date,
): Promise<GameGap[]> {
  return gameGaps(
    graph,
    await gapGames(db, gapGamesOf(playerId, graph.side, now)),
  );
}

/** An aggregate without a group by: exactly one row. */
const stampRowsSchema = z.tuple([
  z.object({
    games: z.number().int(),
    tracedAt: z.date().nullable(),
    mistakes: z.number().int(),
    mistakeDigest: z.string(),
  }),
]);

/**
 * A stamp of what `ownGameGaps` reads besides the repertoire (#521): the
 * player's games it counts (how many, and the latest time one was traced:
 * a trace and the time a game was played are only written together with
 * `traced_at`) and their mistakes now (how many, and a digest of which:
 * a later repertoire change only marks the rows, so no timestamp moves).
 * The same stamp for the same repertoire means the same gaps. Scoped to
 * `playerId`, the session account, like the gaps themselves.
 */
export async function gapGamesStamp(
  db: Executor,
  playerId: string,
  side: Side,
  now: Date,
): Promise<string> {
  const current = and(
    eq(gameDeviations.gameId, importedGames.id),
    eq(gameDeviations.current, true),
  );
  const [row] = stampRowsSchema.parse(
    await db
      .select({
        games: countDistinct(importedGames.id),
        tracedAt: max(importedGames.tracedAt),
        mistakes: count(gameDeviations.gameId),
        mistakeDigest: sql<string>`md5(coalesce(string_agg(${gameDeviations.gameId}::text || ' ' || ${gameDeviations.moveKey}, ',' order by ${gameDeviations.gameId}, ${gameDeviations.moveKey}), ''))`,
      })
      .from(importedGames)
      .leftJoin(gameDeviations, current)
      .where(gapGamesOf(playerId, side, now)),
  );
  return [
    row.games,
    row.tracedAt?.toISOString() ?? '-',
    row.mistakes,
    row.mistakeDigest,
  ].join('|');
}
