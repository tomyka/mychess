/**
 * Today's list of repertoires (R-221): each repertoire the player trains,
 * the ones with due moves first (R-207's order), then the rest in learn
 * order (R-145), each with its due count, the button it shows (R-243,
 * R-273), and its R-151 standing for the learned
 * percentage (R-177) and Mastered (R-178), with its mastered share (R-322).
 */
import type { RepertoireGraph } from '../repertoire/graph';
import { repertoireStanding, type Standing } from './coach-progress';
import { repertoireLearning } from './learn-outlook';
import type { TrackedReview } from './move-state';
import { masteredShare } from './progress';
import type { TrainingRepertoire } from './scope';
import { dueByRepertoire, type TrainingDay } from './training-day';

/**
 * What a button starts (R-243, R-273): Review N when moves are due, else
 * Learn 1 variation, naming the variation, when one may be learned today, else
 * nothing.
 */
export type TodayAction =
  | { readonly kind: 'review'; readonly count: number }
  | { readonly kind: 'learn'; readonly variationId: string }
  | null;

/** One repertoire as Today lists it. */
export interface TodayRow {
  readonly repertoireId: string;
  /** Its Reviews due now, as a review of it alone asks them; 0 when paused. */
  readonly due: number;
  /** Its button: `todayAction` of its due moves and the variation it may learn. */
  readonly action: TodayAction;
  /** Its moves' R-151 states and whether it is mastered. */
  readonly standing: Standing;
  /** Its own moves mastered, as a rounded-down percentage (R-322); null with none learned. */
  readonly masteredShare: number | null;
}

/** What a row says of where the player stands on its repertoire. */
type RowProgress = Pick<TodayRow, 'standing' | 'masteredShare'>;

/** The standing and mastered share of `graph` as of `now`. */
function rowProgress(
  graph: RepertoireGraph,
  tracked: ReadonlyMap<string, TrackedReview>,
  now: Date,
): RowProgress {
  return {
    standing: repertoireStanding(graph, tracked, now),
    masteredShare: masteredShare(graph, tracked, now),
  };
}

/**
 * The day's Reviews with how each entered training ("I know this" before
 * R-274, or a learn pass).
 */
export const trackedReviews = (
  day: Pick<TrainingDay, 'reviews' | 'skippedLearnPass'>,
): Map<string, TrackedReview> =>
  new Map(
    [...day.reviews].map(([key, review]) => [
      key,
      { review, skippedLearnPass: day.skippedLearnPass.has(key) },
    ]),
  );

/**
 * The one rule for what to start (R-243, R-273): review `due` moves before
 * learning `learnVariation`, the variation that may be learned now, else
 * nothing. A row's button and Today's hero both take it.
 */
export function todayAction(
  due: number,
  learnVariation: string | null,
): TodayAction {
  if (due > 0) return { kind: 'review', count: due };
  return learnVariation === null
    ? null
    : { kind: 'learn', variationId: learnVariation };
}

/** The variation a learn session of `repertoireId` alone teaches now; null when it may not learn. */
function variationToStart(
  day: TrainingDay,
  repertoireId: string,
): string | null {
  const { start, variationId } = repertoireLearning(day, repertoireId);
  return start.kind === 'drill' ? variationId : null;
}

/**
 * A row of `repertoire` with `due` Reviews due now. Its button asks only
 * today's share: the due moves cut at the Review budget left (R-300), so
 * with none left it offers Learn instead.
 */
function rowOf(
  day: TrainingDay,
  repertoire: TrainingRepertoire,
  due: number,
  progress: RowProgress,
): TodayRow {
  return {
    repertoireId: repertoire.id,
    due,
    action: todayAction(
      Math.min(due, day.limits.reviews),
      variationToStart(day, repertoire.id),
    ),
    ...progress,
  };
}

/** Today's rows at `now`. */
export function todayRows(day: TrainingDay, now: Date): TodayRow[] {
  const tracked = trackedReviews(day);
  const due = dueByRepertoire(day, now);
  const rank = new Map(due.map((d, i) => [d.repertoireId, i]));
  const dueOf = new Map(due.map((d) => [d.repertoireId, d.due]));
  const rankOf = (id: string): number => rank.get(id) ?? due.length;
  // The sort is stable: rows of equal rank keep the learn order.
  return [...day.repertoires]
    .sort((a, b) => rankOf(a.id) - rankOf(b.id))
    .map((repertoire) =>
      rowOf(
        day,
        repertoire,
        dueOf.get(repertoire.id) ?? 0,
        rowProgress(repertoire.graph, tracked, now),
      ),
    );
}
