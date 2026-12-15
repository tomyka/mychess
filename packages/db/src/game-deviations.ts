/**
 * Real games in training (#498, R-315). `traceGames` reads the player's
 * games not yet traced: it stores each game's trace (chess `gameTrace`),
 * finds its first mistake against the repertoires the player trains (chess
 * `firstMistake`) and applies it once per game and move: a row in
 * game_deviations, and a lapse when the domain allows one
 * (`deviationLapse`). An upload and an account import call it; Today calls
 * it too, which passes over the games stored before #498 once. Every
 * statement is scoped to `playerId`, the session account.
 */
import {
  coverOf,
  firstMistake,
  gameTrace,
  grade,
  pgnGameTime,
  readSingleGame,
  SIDES,
  type GameMistake,
  type ReviewState,
  type TrainingRepertoire,
} from '@mychess/chess';
import { deviationLapse, gameReviewTime } from '@mychess/domain';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from './client';
import { forgetOtherCovers } from './game-trace-covers';
import { ownedBy } from './imported-games';
import { gameDeviations, gamePositions, importedGames } from './schema';
import { trainingEntries } from './training/entries';
import { lockReviews, reviewRow } from './training/reviews';
import { serialiseTraining } from './training/serialise';
import { reviews } from './training-schema';

/** The most games one call traces: an upload's worth, so a page stays quick. */
const TRACE_BATCH = 200;

const storedRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    pgn: z.string(),
    side: z.enum(SIDES),
    playedOn: z.iso.date().nullable(),
    createdAt: z.date(),
  }),
);
/** A stored game, with what tracing it reads. */
type TraceableGame = z.infer<typeof storedRowsSchema>[number];

const storedColumns = {
  id: importedGames.id,
  pgn: importedGames.pgn,
  side: importedGames.side,
  playedOn: importedGames.playedOn,
  createdAt: importedGames.createdAt,
};

/** The player's games not yet traced, oldest stored first, at most `limit`. */
async function untraced(
  tx: Tx,
  playerId: string,
  limit: number,
): Promise<TraceableGame[]> {
  return storedRowsSchema.parse(
    await tx
      .select(storedColumns)
      .from(importedGames)
      .where(and(ownedBy(playerId), isNull(importedGames.tracedAt)))
      .orderBy(asc(importedGames.createdAt), asc(importedGames.id))
      .limit(limit),
  );
}

/** The times of the player's traced games of `ids`, oldest first. Package-internal. */
export async function playedTimes(
  tx: Tx,
  playerId: string,
  ids: readonly string[],
): Promise<{ readonly id: string; readonly playedAt: Date }[]> {
  if (ids.length === 0) return [];
  return playedRowsSchema.parse(
    await tx
      .select({ id: importedGames.id, playedAt: importedGames.playedAt })
      .from(importedGames)
      .where(and(ownedBy(playerId), inArray(importedGames.id, [...ids])))
      .orderBy(asc(importedGames.playedAt), asc(importedGames.id)),
  );
}

/** A traced game has its time (the imported_games_played_at_check). */
const playedRowsSchema = z.array(
  z.object({ id: z.uuid(), playedAt: z.date() }),
);

/** A stored game's main line and when it was played, as its PGN says. */
function readStored(
  game: TraceableGame,
  now: Date,
): { moves: readonly string[]; at: Date } {
  const read = readSingleGame(game.pgn, 1);
  const moves = read.ok ? read.value.moves : [];
  const pgnTime = read.ok ? pgnGameTime(read.value.headers) : null;
  const at = gameReviewTime(
    { pgnTime, playedOn: game.playedOn, storedAt: game.createdAt },
    now,
  );
  return { moves, at };
}

/** A stored game read: its main line and when it was played. */
interface ReadGame {
  readonly game: TraceableGame;
  readonly moves: readonly string[];
  readonly at: Date;
}

/**
 * `games` read, the oldest game time first (then by id), so the lapses a
 * batch applies do not depend on the order the games were stored in: a
 * lapse at a later game's time would refuse an earlier game's.
 */
function oldestFirst(games: readonly TraceableGame[], now: Date): ReadGame[] {
  return games
    .map((game) => ({ game, ...readStored(game, now) }))
    .sort(
      (a, b) =>
        a.at.getTime() - b.at.getTime() ||
        (a.game.id < b.game.id ? -1 : a.game.id > b.game.id ? 1 : 0),
    );
}

/** What a pass works against, inside its transaction. Package-internal. */
export interface Pass {
  readonly tx: Tx;
  readonly playerId: string;
  readonly now: Date;
  readonly repertoires: readonly TrainingRepertoire[];
}

/** Lapses a locked Review at `at`, storing its new FSRS columns. */
async function lapse(pass: Pass, review: ReviewState, at: Date) {
  const lapsed = grade(review, 'lapse', at);
  await pass.tx
    .update(reviews)
    .set({ ...reviewRow(lapsed), updatedAt: pass.now })
    .where(
      and(eq(reviews.playerId, pass.playerId), eq(reviews.moveKey, lapsed.key)),
    );
}

/**
 * Records `mistake` of game `gameId` once per move, lapsing the moves the
 * domain allows. Package-internal.
 */
export async function applyMistake(
  pass: Pass,
  gameId: string,
  mistake: GameMistake,
  at: Date,
): Promise<void> {
  const locked = await lockReviews(pass.tx, pass.playerId, mistake.expected);
  for (const moveKey of mistake.expected) {
    const review = locked.get(moveKey);
    const decision = deviationLapse(
      review && { lastReview: review.fsrs.last_review ?? null },
      at,
      pass.now,
    );
    const inserted = insertedRowsSchema.parse(
      await pass.tx
        .insert(gameDeviations)
        .values({
          gameId,
          moveKey,
          playedSan: mistake.played,
          lapsed: decision.ok,
          createdAt: pass.now,
        })
        .onConflictDoNothing()
        .returning({ moveKey: gameDeviations.moveKey }),
    );
    if (inserted.length > 0 && decision.ok && review !== undefined)
      await lapse(pass, review, decision.value.at);
  }
  // A row kept from before (the game's side changed back) counts again.
  await pass.tx
    .update(gameDeviations)
    .set({ current: true })
    .where(
      and(
        eq(gameDeviations.gameId, gameId),
        inArray(gameDeviations.moveKey, [...mistake.expected]),
      ),
    );
}

const insertedRowsSchema = z.array(z.object({ moveKey: z.string() }));

/** Traces one game: its positions, its first mistake applied, marked traced. */
async function traceOne(
  pass: Pass,
  { game, moves, at }: ReadGame,
): Promise<void> {
  const trace = gameTrace(moves, game.side);
  await pass.tx.delete(gamePositions).where(eq(gamePositions.gameId, game.id));
  if (trace.length > 0)
    await pass.tx.insert(gamePositions).values(
      trace.map((position, step) => ({
        gameId: game.id,
        step,
        positionKey: position.key,
        san: position.san,
      })),
    );
  const mistake = firstMistake(trace, coverOf(pass.repertoires, game.side));
  if (mistake !== null) await applyMistake(pass, game.id, mistake, at);
  await pass.tx
    .update(importedGames)
    .set({ tracedAt: pass.now, playedAt: at })
    .where(and(ownedBy(pass.playerId), eq(importedGames.id, game.id)));
}

/**
 * Traces up to `limit` of the player's games not yet traced and applies
 * their mistakes (R-315), under the player's training lock, so a training
 * batch and a pass never grade the same Review at once. Idempotent: a
 * traced game is not read again, and a mistake is applied once per game
 * and move. Returns how many games it traced.
 */
export async function traceGames(
  db: Executor,
  playerId: string,
  now: Date,
  limit: number = TRACE_BATCH,
): Promise<number> {
  // Most calls (Today) find nothing to trace: no lock, no transaction.
  if (!(await hasUntracedGames(db, playerId))) return 0;
  return db.transaction(async (tx) => {
    await serialiseTraining(tx, playerId);
    const games = await untraced(tx, playerId, limit);
    if (games.length === 0) return 0;
    const entries = await trainingEntries(tx, playerId);
    const pass: Pass = {
      tx,
      playerId,
      now,
      repertoires: entries.map((e) => e.repertoire),
    };
    for (const read of oldestFirst(games, now)) await traceOne(pass, read);
    const sides = new Set(games.map((game) => game.side));
    await forgetOtherCovers(tx, playerId, pass.repertoires, sides);
    return games.length;
  });
}

/** Whether the player has a game not yet traced. */
async function hasUntracedGames(
  db: Executor,
  playerId: string,
): Promise<boolean> {
  const rows = z.array(z.object({ id: z.uuid() })).parse(
    await db
      .select({ id: importedGames.id })
      .from(importedGames)
      .where(and(ownedBy(playerId), isNull(importedGames.tracedAt)))
      .limit(1),
  );
  return rows.length > 0;
}
