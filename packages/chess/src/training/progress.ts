/**
 * Progress over Reviews: mastery of a scope and weak spots (R-56), and the
 * reconciliation of Reviews with the repertoires after a coach edit (Q30).
 */
import { playerKeys, type RepertoireGraph } from '../repertoire/graph';
import { moveState, type TrackedReview } from './move-state';
import { DAY_MS, retrievability, type ReviewState } from './schedule';
import {
  repertoireKeys,
  scopeKeys,
  type Scope,
  type TrainingRepertoire,
} from './scope';

/** R-56: a set of moves is mastered when every move has at least this recall. */
export const MASTERY_RETENTION = 0.9;
/** R-56: a move with recall below this is a weak spot. */
export const WEAK_RETENTION = 0.7;
/** R-56: a move with this many lapses within the window is a weak spot. */
export const WEAK_LAPSES = 2;
export const WEAK_WINDOW_DAYS = 30;

export interface WeakSpot {
  readonly key: string;
  readonly recentLapses: number;
  readonly recall: number;
}

/**
 * R-178: a move counts towards mastery when it is learned (R-151: not due,
 * not skipped, not not-started) and the player still recalls it well.
 */
function masteredMove(tracked: TrackedReview | undefined, now: Date): boolean {
  return (
    tracked !== undefined &&
    moveState(tracked, now) === 'learned' &&
    retrievability(tracked.review, now) >= MASTERY_RETENTION
  );
}

/**
 * Whether the scope is mastered at `now` (R-56, R-178): every move it covers
 * is learned and recalled well. A due move breaks mastery until it is
 * reviewed; a skipped move counts only after its first Review. A scope
 * without moves (an empty line, an unknown variation) is not mastered: there
 * is nothing to master.
 */
export function mastered(
  scope: Scope,
  reviews: ReadonlyMap<string, TrackedReview>,
  now: Date,
): boolean {
  const all = scopeKeys(scope);
  return (
    all.length > 0 && all.every((key) => masteredMove(reviews.get(key), now))
  );
}

/**
 * Reviews that lapse often or are fading, the weakest first. A Review whose
 * move a coach edit removed goes dormant (`reconcile`) but keeps its state;
 * pass the player's `repertoires` to leave such dormant Reviews out.
 * Without them every Review counts.
 */
export function weakSpots(
  reviews: ReadonlyMap<string, ReviewState>,
  now: Date,
  repertoires?: readonly TrainingRepertoire[],
): WeakSpot[] {
  const currentKeys = repertoires && repertoireKeys(repertoires);
  const since = now.getTime() - WEAK_WINDOW_DAYS * DAY_MS;
  return [...reviews.values()]
    .filter((review) => currentKeys?.has(review.key) ?? true)
    .map((review) => ({
      key: review.key,
      recentLapses: review.lapses.filter((at) => at.getTime() >= since).length,
      recall: retrievability(review, now),
    }))
    .filter((s) => s.recentLapses >= WEAK_LAPSES || s.recall < WEAK_RETENTION)
    .sort((a, b) => b.recentLapses - a.recentLapses || a.recall - b.recall);
}

/**
 * Whether every player move of `graph` is tracked (R-129, R-181: an
 * Assignment is done). `tracked` holds the keys with a Review: the learn
 * pass passed or "I know this" (R-58, before R-274). Nothing to track
 * counts as done.
 */
export function allTracked(
  graph: RepertoireGraph,
  tracked: ReadonlySet<string>,
): boolean {
  return playerKeys(graph).every((k) => tracked.has(k));
}

export interface Reconciliation {
  /** Current keys with a review: their review state carries on. */
  readonly kept: readonly string[];
  /** Current keys without a review: they join the learn queue. */
  readonly toLearn: readonly string[];
  /** Reviewed keys the repertoire no longer holds: they leave review. */
  readonly dormant: readonly string[];
}

/**
 * Reconciles the player's Reviews with the repertoires they hold (R-23, R-44,
 * ruling Q30). A changed move has a new key, so it lands in `toLearn` and
 * its old key goes dormant. A paused repertoire (R-46) is still held, so its
 * Reviews are kept. The Reviews already say what was there before, so no
 * previous version of a repertoire is needed.
 */
export function reconcile(
  repertoires: readonly TrainingRepertoire[],
  reviews: ReadonlyMap<string, unknown>,
): Reconciliation {
  const currentKeys = repertoireKeys(repertoires);
  const current = [...currentKeys].sort();
  return {
    kept: current.filter((k) => reviews.has(k)),
    toLearn: current.filter((k) => !reviews.has(k)),
    dormant: [...reviews.keys()].filter((k) => !currentKeys.has(k)).sort(),
  };
}
