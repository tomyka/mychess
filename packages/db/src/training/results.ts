/**
 * Records the training results the browser queued (S6 decisions 2-6). The
 * domain decides each result (canRecord, acceptResult); this module loads
 * the facts, holds the touched Reviews FOR UPDATE, applies the results in
 * answer order and logs every one that is neither a duplicate nor names
 * something the player does not hold.
 */
import {
  grade,
  playerKeys,
  practiceLapse,
  startReview,
  type Outcome,
  type RepertoireGraph,
  type ReviewState,
} from '@mychess/chess';
import {
  acceptResult,
  canRecord,
  clampAnsweredAt,
  isLogged,
  resultAnswer,
  type RecordFacts,
  type ResultAnswer,
  type ResultStatus,
  type StoredFacts,
  type TrainingResult,
} from '@mychess/domain';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from '../client';
import { reviewResults, reviews } from '../training-schema';
import {
  completeTrackedVariations,
  noteTrackedMove,
} from './variation-learning';
import { trainingEntries } from './entries';
import { lockReviews, reviewRow } from './reviews';
import { serialiseTraining } from './serialise';

/** What recording made of one result; a duplicate never gets this far. */
type Status = Exclude<ResultStatus, 'duplicate'>;

/** A training repertoire as recording needs it: paused, and the keys it holds. */
interface Trained {
  readonly paused: boolean;
  readonly keys: ReadonlySet<string>;
  /** Its graph, which variation learning reads (R-270). */
  readonly graph: RepertoireGraph;
}

/** What one batch is recorded against, inside its transaction. */
interface Recording {
  readonly tx: Tx;
  readonly playerId: string;
  readonly now: Date;
  readonly trained: ReadonlyMap<string, Trained>;
  /** The locked Reviews, by key, updated as results apply. */
  readonly reviews: Map<string, ReviewState>;
}

/** What the domain decided for one result. */
type Decision =
  | { readonly kind: 'answer'; readonly status: Status }
  | { readonly kind: 'learn'; readonly at: Date }
  | {
      readonly kind: 'grade';
      readonly at: Date;
      readonly review: ReviewState;
      readonly outcome: Outcome;
      /** A miss in practice (R-320): the Lapse, due now. */
      readonly practice: boolean;
    };

const answered = (status: Status): Decision => ({ kind: 'answer', status });

const factsOf = (
  trained: Trained | undefined,
  moveKey: string,
): RecordFacts => ({
  repertoire: trained && {
    paused: trained.paused,
    holds: trained.keys.has(moveKey),
  },
});

const storedOf = (review: ReviewState | undefined): StoredFacts =>
  review === undefined
    ? { exists: false }
    : { exists: true, lastReview: review.fsrs.last_review ?? null };

/** canRecord, then acceptResult against the Review as it stands. */
function decide(rec: Recording, result: TrainingResult): Decision {
  const { kind, moveKey, repertoireId, answeredAt } = result;
  const recordable = canRecord(
    kind,
    factsOf(rec.trained.get(repertoireId), moveKey),
  );
  if (!recordable.ok) return answered(recordable.refusal);
  const review = rec.reviews.get(moveKey);
  const accepted = acceptResult(kind, answeredAt, storedOf(review), rec.now);
  if (!accepted.ok) return answered(accepted.refusal);
  const { verdict, at } = accepted.value;
  if (verdict === 'stale') return answered('stale');
  // acceptResult refuses a graded result without a Review, so a result
  // that gets here without one is a newly tracked move.
  if (kind === 'tracked' || review === undefined) return { kind: 'learn', at };
  const practice = result.practice === true;
  return { kind: 'grade', at, review, outcome: kind, practice };
}

/**
 * The Review a graded result leaves: graded with its outcome, or for a
 * practice miss (R-320) the Lapse, due now. The schema lets practice name
 * only a miss.
 */
function gradedBy(decision: Extract<Decision, { kind: 'grade' }>): ReviewState {
  const { review, outcome, at, practice } = decision;
  return practice && outcome !== 'pass'
    ? practiceLapse(review, outcome, at)
    : grade(review, outcome, at);
}

const insertedSchema = z.array(z.object({ moveKey: z.string() }));

/**
 * Tells variation learning a move its result says variation `variationId` taught
 * (R-270); a result naming no variation (an older tab) starts none. A
 * concurrent edit deleting that variation can make the batch fail on
 * variation_learning_variation_fk; the browser keeps the batch and its retry
 * heals itself, as the variation is then gone from the graph and starts
 * nothing (`holds` is false). Do not add a retry on 23503 here.
 */
async function noteVariation(
  rec: Recording,
  { moveKey, repertoireId, variationId }: TrainingResult,
  at: Date,
): Promise<void> {
  const trained = rec.trained.get(repertoireId);
  if (variationId === undefined || trained === undefined) return;
  await noteTrackedMove(rec.tx, {
    playerId: rec.playerId,
    repertoireId,
    graph: trained.graph,
    variationId,
    moveKey,
    at,
    now: rec.now,
  });
}

/**
 * Starts the Review of a learned move, taught by `repertoireId` (R-238),
 * and notes its variation (R-270). Another batch may have learned it since
 * the lock was taken (no row existed to lock); then this one is stale.
 */
async function learn(
  rec: Recording,
  result: TrainingResult,
  at: Date,
): Promise<Status> {
  const { moveKey, repertoireId } = result;
  const review = startReview(moveKey, at);
  const inserted = insertedSchema.parse(
    await rec.tx
      .insert(reviews)
      .values({
        playerId: rec.playerId,
        ...reviewRow(review),
        learnedAt: at,
        learnedFromRepertoireId: repertoireId,
        createdAt: rec.now,
        updatedAt: rec.now,
      })
      .onConflictDoNothing()
      .returning({ moveKey: reviews.moveKey }),
  );
  if (inserted.length === 0) return 'stale';
  rec.reviews.set(moveKey, review);
  await noteVariation(rec, result, at);
  return 'applied';
}

/** Grades a locked Review and stores its new FSRS columns and lapse history. */
async function regrade(
  rec: Recording,
  decision: Extract<Decision, { kind: 'grade' }>,
): Promise<Status> {
  const review = gradedBy(decision);
  await rec.tx
    .update(reviews)
    .set({ ...reviewRow(review), updatedAt: rec.now })
    .where(
      and(eq(reviews.playerId, rec.playerId), eq(reviews.moveKey, review.key)),
    );
  rec.reviews.set(review.key, review);
  return 'applied';
}

async function recordOne(
  rec: Recording,
  result: TrainingResult,
): Promise<Status> {
  const decision = decide(rec, result);
  switch (decision.kind) {
    case 'answer':
      return decision.status;
    case 'learn':
      return learn(rec, result, decision.at);
    case 'grade':
      return regrade(rec, decision);
  }
}

/** The batch's results in answer order (clamped), then batch order. */
const inAnswerOrder = (batch: readonly TrainingResult[], now: Date) =>
  batch
    .map((result, index) => ({
      result,
      index,
      at: clampAnsweredAt(result.answeredAt, now),
    }))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.index - b.index);

const idRowsSchema = z.array(z.object({ resultId: z.string() }));

/**
 * The batch's result ids this player already logged. Results are keyed by
 * player and id, so another account's ids are neither read nor in the way:
 * no id can be probed through a `duplicate` answer, and none can block this
 * player's result.
 */
async function loggedIds(
  tx: Tx,
  playerId: string,
  batch: readonly TrainingResult[],
): Promise<Set<string>> {
  const rows = idRowsSchema.parse(
    await tx
      .select({ resultId: reviewResults.resultId })
      .from(reviewResults)
      .where(
        and(
          eq(reviewResults.playerId, playerId),
          inArray(
            reviewResults.resultId,
            batch.map((r) => r.resultId),
          ),
        ),
      ),
  );
  return new Set(rows.map((r) => r.resultId));
}

/** The player's training repertoires, by id: paused, and the keys each holds. */
async function trainedBy(
  tx: Tx,
  playerId: string,
): Promise<Map<string, Trained>> {
  const entries = await trainingEntries(tx, playerId);
  return new Map(
    entries.map(({ repertoire }) => [
      repertoire.id,
      {
        paused: repertoire.paused,
        keys: new Set(playerKeys(repertoire.graph)),
        graph: repertoire.graph,
      },
    ]),
  );
}

type LogRow = typeof reviewResults.$inferInsert;

/**
 * After every result of a batch is applied: completes the open variations
 * its learned moves completed, in any repertoire (R-270, R-271), and
 * writes the log.
 */
async function finish(rec: Recording, log: readonly LogRow[]): Promise<void> {
  if (log.some((entry) => entry.kind === 'tracked' && entry.applied))
    await completeTrackedVariations(
      rec.tx,
      rec.playerId,
      (id) => rec.trained.get(id)?.graph,
      rec.now,
    );
  if (log.length === 0) return;
  await rec.tx
    .insert(reviewResults)
    .values([...log])
    .onConflictDoNothing({
      target: [reviewResults.playerId, reviewResults.resultId],
    });
}

/**
 * Records a parsed batch for `playerId` (the session account) at `now`, in
 * one transaction (S6 decisions 2-6). Returns one answer per result, in
 * the batch's order. Results apply in answer order, `answeredAt` clamped
 * to [now - 7 days, now]; a result id the player already logged, or seen
 * earlier in the batch, is a duplicate and nothing is done for it. Every
 * other result is logged, applied or not, but for a training.notHeld
 * refusal. The player's training writes run one at a
 * time (serialiseTraining).
 */
export function recordResults(
  db: Executor,
  playerId: string,
  batch: readonly TrainingResult[],
  now: Date,
): Promise<ResultAnswer[]> {
  if (batch.length === 0) return Promise.resolve([]);
  return db.transaction(async (tx) => {
    await serialiseTraining(tx, playerId);
    const rec: Recording = {
      tx,
      playerId,
      now,
      trained: await trainedBy(tx, playerId),
      reviews: await lockReviews(
        tx,
        playerId,
        [...new Set(batch.map((r) => r.moveKey))].sort(),
      ),
    };
    const seen = await loggedIds(tx, playerId, batch);
    const answers: { index: number; answer: ResultAnswer }[] = [];
    const log: LogRow[] = [];
    for (const { result, index, at } of inAnswerOrder(batch, now)) {
      const { resultId } = result;
      if (seen.has(resultId)) {
        answers.push({ index, answer: resultAnswer(resultId, 'duplicate') });
        continue;
      }
      seen.add(resultId);
      const status = await recordOne(rec, result);
      answers.push({ index, answer: resultAnswer(resultId, status) });
      if (!isLogged(status)) continue;
      log.push({
        resultId,
        playerId,
        moveKey: result.moveKey,
        repertoireId: result.repertoireId,
        kind: result.kind,
        answeredAt: at,
        applied: status === 'applied',
        receivedAt: now,
      });
    }
    await finish(rec, log);
    return answers.sort((a, b) => a.index - b.index).map((a) => a.answer);
  });
}
