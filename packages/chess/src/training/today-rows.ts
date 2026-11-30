/**
 * Today's list of repertoires (R-221): each repertoire the player trains,
 * the ones with due moves first (R-207's order), then the rest in learn
 * order (R-145), each with its due count, the new moves a learn session of
 * it alone would teach (R-243), and its R-151 standing for the learned
 * percentage (R-177) and Mastered (R-178).
 */
import { repertoireStanding, type Standing } from './coach-progress';
import { repertoireToLearn } from './learn-outlook';
import type { TrackedReview } from './move-state';
import type { TrainingRepertoire } from './scope';
import { dueByRepertoire, type TrainingDay } from './training-day';

/**
 * What a button starts, with the count it shows (R-243): Review N when
 * moves are due, else Learn N new when new moves are left today, else
 * nothing.
 */
export type TodayAction =
  | { readonly kind: 'review'; readonly count: number }
  | { readonly kind: 'learn'; readonly count: number }
  | null;

/** One repertoire as Today lists it. */
export interface TodayRow {
  readonly repertoireId: string;
  /** Its Reviews due now, as a review of it alone asks them; 0 when paused. */
  readonly due: number;
  /**
   * The new moves a learn session of it alone teaches now
   * (`repertoireToLearn`); 0 when paused or the allowance is used.
   */
  readonly toLearn: number;
  /** Its button: `todayAction` of its due and new moves. */
  readonly action: TodayAction;
  /** Its moves' R-151 states and whether it is mastered. */
  readonly standing: Standing;
}

/** The day's Reviews with how each entered training ("I know this" or not). */
export const trackedReviews = (
  day: Pick<TrainingDay, 'reviews' | 'knownWithoutLearning'>,
): Map<string, TrackedReview> =>
  new Map(
    [...day.reviews].map(([key, review]) => [
      key,
      { review, knownWithoutLearning: day.knownWithoutLearning.has(key) },
    ]),
  );

/**
 * The one rule for what to start (R-243): review `due` moves before
 * learning `toLearn` new ones, else nothing. A row's button and Today's
 * hero both take it.
 */
export function todayAction(due: number, toLearn: number): TodayAction {
  if (due > 0) return { kind: 'review', count: due };
  return toLearn > 0 ? { kind: 'learn', count: toLearn } : null;
}

/** A row of `repertoire` with `due` Reviews due now. */
function rowOf(
  day: TrainingDay,
  repertoire: TrainingRepertoire,
  due: number,
  standing: Standing,
): TodayRow {
  // Reads the day's one learn outlook, planned once for every row. Honours
  // a focus naming this repertoire; Today's day has none.
  const toLearn = repertoireToLearn(day, repertoire.id);
  return {
    repertoireId: repertoire.id,
    due,
    toLearn,
    action: todayAction(due, toLearn),
    standing,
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
        repertoireStanding(repertoire.graph, tracked, now),
      ),
    );
}
