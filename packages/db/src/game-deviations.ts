/**
 * A traced game's mistake applied (#498, R-315, R-318): its first mistake
 * against the repertoires the player trains now (chess `firstMistake`) is
 * its one mistake for review priority. Each repertoire move it deviates
 * from is recorded once in game_deviations, lapsed when the domain allows
 * (`deviationLapse`), and stays recorded: when a later repertoire change
 * makes another point of the game its mistake, the rows are only marked
 * (`deviationChange`), so a lapse is never undone nor applied twice.
 * Package-internal: the game sync (`syncGameTraining`) settles games under
 * the player's training lock. Every statement is scoped to `playerId`, the
 * session account, through the games the caller read for it.
 */
import {
  coverOf,
  firstMistake,
  grade,
  SIDES,
  type Cover,
  type GameMistake,
  type GameTrace,
  type ReviewState,
  type Side,
  type TrainingRepertoire,
} from '@mychess/chess';
import {
  deviationChange,
  deviationLapse,
  type RecordedDeviations,
} from '@mychess/domain';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from './client';
import { gameDeviations } from './schema';
import { lockReviews, reviewRow } from './training/reviews';
import { reviews } from './training-schema';

/** What a sync works against, inside its transaction. */
export interface Pass {
  readonly tx: Tx;
  readonly playerId: string;
  readonly now: Date;
  readonly repertoires: readonly TrainingRepertoire[];
}

/** A traced game to settle: its side, its stored time and trace. */
export interface TracedGame {
  readonly id: string;
  readonly side: Side;
  readonly playedAt: Date;
  readonly trace: GameTrace;
}

const recordedRowsSchema = z.array(
  z.object({ gameId: z.uuid(), moveKey: z.string(), current: z.boolean() }),
);

/** The deviations recorded for the games of `ids`, by game. */
async function recordedOf(
  tx: Tx,
  ids: readonly string[],
): Promise<Map<string, Map<string, boolean>>> {
  const rows = recordedRowsSchema.parse(
    await tx
      .select({
        gameId: gameDeviations.gameId,
        moveKey: gameDeviations.moveKey,
        current: gameDeviations.current,
      })
      .from(gameDeviations)
      .where(inArray(gameDeviations.gameId, [...ids])),
  );
  const recorded = new Map<string, Map<string, boolean>>();
  for (const { gameId, moveKey, current } of rows)
    recorded.set(
      gameId,
      (recorded.get(gameId) ?? new Map<string, boolean>()).set(
        moveKey,
        current,
      ),
    );
  return recorded;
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

const insertedRowsSchema = z.array(z.object({ moveKey: z.string() }));

/** Records `game`'s mistake on each of `fresh`, lapsing what the domain allows. */
async function record(
  pass: Pass,
  game: TracedGame,
  mistake: GameMistake,
  fresh: readonly string[],
): Promise<void> {
  const locked = await lockReviews(pass.tx, pass.playerId, fresh);
  for (const moveKey of fresh) {
    const review = locked.get(moveKey);
    const decision = deviationLapse(
      review && { lastReview: review.fsrs.last_review ?? null },
      game.playedAt,
      pass.now,
    );
    const inserted = insertedRowsSchema.parse(
      await pass.tx
        .insert(gameDeviations)
        .values({
          gameId: game.id,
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
}

/** Marks the game's rows of `keys` its mistake now, and the others not. */
async function reflag(
  pass: Pass,
  gameId: string,
  keys: readonly string[],
): Promise<void> {
  const ofGame = eq(gameDeviations.gameId, gameId);
  await pass.tx.update(gameDeviations).set({ current: false }).where(ofGame);
  if (keys.length > 0)
    await pass.tx
      .update(gameDeviations)
      .set({ current: true })
      .where(and(ofGame, inArray(gameDeviations.moveKey, [...keys])));
}

/** Settles one game against `cover`; whether its deviations changed. */
async function settleOne(
  pass: Pass,
  game: TracedGame,
  cover: Cover,
  recorded: RecordedDeviations,
): Promise<boolean> {
  const mistake = firstMistake(game.trace, cover);
  const keys = mistake?.expected ?? [];
  const { fresh, reflag: flags } = deviationChange(recorded, keys);
  if (mistake !== null && fresh.length > 0)
    await record(pass, game, mistake, fresh);
  if (flags) await reflag(pass, game.id, keys);
  return fresh.length > 0 || flags;
}

/**
 * Settles `games`, in the order given (the caller's: oldest game time
 * first, so a lapse at a later game's time never refuses an earlier
 * game's), against the cover of their side; returns how many games' deviations changed.
 */
export async function settleGames(
  pass: Pass,
  games: readonly TracedGame[],
): Promise<number> {
  if (games.length === 0) return 0;
  const covers = new Map(
    SIDES.map((side) => [side, coverOf(pass.repertoires, side)]),
  );
  const recorded = await recordedOf(
    pass.tx,
    games.map((game) => game.id),
  );
  let changed = 0;
  for (const game of games) {
    const cover = covers.get(game.side) ?? new Map<string, never>();
    const known = recorded.get(game.id) ?? new Map<string, boolean>();
    if (await settleOne(pass, game, cover, known)) changed += 1;
  }
  return changed;
}
