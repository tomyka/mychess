/**
 * Progress over Reviews: mastery of a scope (R-56, R-178) and whether a
 * repertoire is all tracked (R-129). Reconciliation after a coach edit
 * (Q29, Q30) has no function of its own: the training day reads the live
 * repertoire moves, so a Review whose move is gone is simply not offered
 * and a new move joins the learn queue (owner, #452).
 */
import { playerKeys, type RepertoireGraph } from '../repertoire/graph';
import { moveState, type TrackedReview } from './move-state';
import { retrievability } from './schedule';
import { scopeKeys, type Scope } from './scope';

/** R-56: a set of moves is mastered when every move has at least this recall. */
export const MASTERY_RETENTION = 0.9;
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
 * without moves (no keys, an unknown variation) is not mastered: there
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
