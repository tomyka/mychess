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
} from '@mychess/chess';
import { gamesSince } from '@mychess/domain';
import { and, asc, eq, gte, isNotNull, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { tracesOf } from './game-training';
import { ownedBy } from './imported-games';
import { gameDeviations, importedGames } from './schema';

const gameRowsSchema = z.array(z.object({ id: z.uuid(), playedAt: z.date() }));

const mistakeRowsSchema = z.array(
  z.object({ gameId: z.uuid(), moveKey: z.string(), playedSan: z.string() }),
);

/** The player's traced games of `graph`'s side played since twelve months before `now`. */
const gapGamesOf = (
  playerId: string,
  graph: RepertoireGraph,
  now: Date,
): SQL | undefined =>
  and(
    ownedBy(playerId),
    eq(importedGames.side, graph.side),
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
  return gameGaps(graph, await gapGames(db, gapGamesOf(playerId, graph, now)));
}
