/**
 * Game traces (#498, R-315): a stored game's positions on the Player's move
 * (chess `gameTrace`) and its time (domain `gameReviewTime`, the one game
 * time, #502), stored once per game and side. Package-internal: the game
 * sync (`syncGameTraining`) traces a player's games not yet traced before
 * it applies their mistakes. Every statement is scoped to `playerId`, the
 * session account.
 */
import { gameTrace, pgnGameTime, readSingleGame, SIDES } from '@mychess/chess';
import { gameReviewTime } from '@mychess/domain';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from './client';
import { ownedBy } from './imported-games';
import { gamePositions, importedGames } from './schema';

/** The most games one sync traces: an upload's worth, so a page stays quick. */
const TRACE_BATCH = 200;

const untracedRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    pgn: z.string(),
    side: z.enum(SIDES),
    playedOn: z.iso.date().nullable(),
    createdAt: z.date(),
  }),
);

/** A game not yet traced, with what tracing it reads. */
type UntracedGame = z.infer<typeof untracedRowsSchema>[number];

const notTraced = (playerId: string) =>
  and(ownedBy(playerId), isNull(importedGames.tracedAt));

/** Whether the player has a game not yet traced. */
export async function hasUntracedGames(
  db: Executor,
  playerId: string,
): Promise<boolean> {
  const rows = z
    .array(z.object({ id: z.uuid() }))
    .parse(
      await db
        .select({ id: importedGames.id })
        .from(importedGames)
        .where(notTraced(playerId))
        .limit(1),
    );
  return rows.length > 0;
}

/** The player's games not yet traced, oldest stored first, a batch at most. */
async function untraced(tx: Tx, playerId: string): Promise<UntracedGame[]> {
  return untracedRowsSchema.parse(
    await tx
      .select({
        id: importedGames.id,
        pgn: importedGames.pgn,
        side: importedGames.side,
        playedOn: importedGames.playedOn,
        createdAt: importedGames.createdAt,
      })
      .from(importedGames)
      .where(notTraced(playerId))
      .orderBy(asc(importedGames.createdAt), asc(importedGames.id))
      .limit(TRACE_BATCH),
  );
}

/** A stored game's main line and its time, as its PGN says. */
function readStored(
  game: UntracedGame,
  now: Date,
): { moves: readonly string[]; playedAt: Date } {
  const read = readSingleGame(game.pgn, 1);
  const moves = read.ok ? read.value.moves : [];
  const pgnTime = read.ok ? pgnGameTime(read.value.headers) : null;
  const playedAt = gameReviewTime(
    { pgnTime, playedOn: game.playedOn, storedAt: game.createdAt },
    now,
  );
  return { moves, playedAt };
}

/** Stores one game's trace and time, and marks it traced at `now`. */
async function traceOne(
  tx: Tx,
  playerId: string,
  game: UntracedGame,
  now: Date,
): Promise<void> {
  const { moves, playedAt } = readStored(game, now);
  const trace = gameTrace(moves, game.side);
  await tx.delete(gamePositions).where(eq(gamePositions.gameId, game.id));
  if (trace.length > 0)
    await tx.insert(gamePositions).values(
      trace.map((position, step) => ({
        gameId: game.id,
        step,
        positionKey: position.key,
        san: position.san,
      })),
    );
  await tx
    .update(importedGames)
    .set({ tracedAt: now, playedAt })
    .where(and(ownedBy(playerId), eq(importedGames.id, game.id)));
}

/**
 * Traces a batch of the player's games not yet traced, in the caller's
 * transaction; returns their ids. A game is traced again only after its
 * side changes (or a migration asks for it).
 */
export async function traceUntraced(
  tx: Tx,
  playerId: string,
  now: Date,
): Promise<string[]> {
  const games = await untraced(tx, playerId);
  for (const game of games) await traceOne(tx, playerId, game, now);
  return games.map((game) => game.id);
}
