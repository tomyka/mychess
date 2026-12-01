/**
 * Today's list of repertoires (R-221): each repertoire the player trains,
 * the ones with due moves first (R-207's order), then the rest in learn
 * order (R-145), each with its due count, the new moves a learn session of
 * it alone would teach (R-243), and its R-151 standing for the learned
 * percentage (R-177) and Mastered (R-178).
 */
import { repertoireStanding, type Standing } from './coach-progress';
import {
  learnChapterOf,
  repertoireLearn,
  repertoireToLearn,
} from './learn-outlook';
import type { TrackedReview } from './move-state';
import type { TrainingRepertoire } from './scope';
import { dueByRepertoire, type TrainingDay } from './training-day';

/**
 * What a button starts (R-243, R-273): Review N when moves are due, else
 * Learn 1 chapter, naming the chapter, when one may be learned today, else
 * nothing.
 */
export type TodayAction =
  | { readonly kind: 'review'; readonly count: number }
  | { readonly kind: 'learn'; readonly chapterId: string }
  | null;

/** One repertoire as Today lists it. */
export interface TodayRow {
  readonly repertoireId: string;
  /** Its Reviews due now, as a review of it alone asks them; 0 when paused. */
  readonly due: number;
  /**
   * The new moves a learn session of it alone teaches now
   * (`repertoireToLearn`): its chapter's, 0 when paused or no chapter may
   * be learned today.
   */
  readonly toLearn: number;
  /** Its button: `todayAction` of its due moves and the chapter it may learn. */
  readonly action: TodayAction;
  /** Its moves' R-151 states and whether it is mastered. */
  readonly standing: Standing;
}

/**
 * The day's Reviews with how each entered training ("I know this" before
 * R-274, or a learn pass).
 */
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
 * The one rule for what to start (R-243, R-273): review `due` moves before
 * learning `learnChapter`, the chapter that may be learned now, else
 * nothing. A row's button and Today's hero both take it.
 */
export function todayAction(
  due: number,
  learnChapter: string | null,
): TodayAction {
  if (due > 0) return { kind: 'review', count: due };
  return learnChapter === null
    ? null
    : { kind: 'learn', chapterId: learnChapter };
}

/** The chapter a learn session of `repertoireId` alone teaches now; null when it may not learn. */
const chapterToStart = (
  day: TrainingDay,
  repertoireId: string,
): string | null =>
  repertoireLearn(day, repertoireId).kind === 'drill'
    ? learnChapterOf(day, repertoireId)
    : null;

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
    action: todayAction(due, chapterToStart(day, repertoire.id)),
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
