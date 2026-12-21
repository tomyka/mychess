/**
 * A player's training day (R-62, R-146, R-269): what their training
 * snapshot holds to drill now. Each repertoire's daily allowance of
 * variations and its open variation, the Reviews due among the moves the
 * active repertoires hold, when the next one comes due, where the
 * repertoires stand, and the screen training starts on. The server (home's
 * counts, the snapshot) and the browser (the drills, graded Reviews in
 * hand) read the same rules from here.
 */
import { withStarted } from './allowance';
import { fromGames, NO_PRIORITY } from './game-priority';
import type { RepertoireGraph } from '../repertoire/graph';
import {
  variationOpenedBy,
  completedOpenVariations,
} from './variation-learning';
import {
  learnStart,
  toLearnCount,
  type LearnDay,
  type LearnStart,
} from './learn-outlook';
import {
  buildQueue,
  heldMoves,
  walkedMoves,
  type QueueItem,
  type QueueLimits,
} from './queue';
import { practiceItems } from './practice';
import { selfTestItems } from './self-test';
import { isDue, startReview, type ReviewState } from './schedule';

/** The training snapshot as plain data: what learning reads, and the rest. */
export interface TrainingDay extends LearnDay {
  /**
   * The player's held Reviews by key, dormant ones left out (R-44); a drill
   * passes its copy graded during the session.
   */
  readonly reviews: ReadonlyMap<string, ReviewState>;
  /**
   * The tracked keys whose Review entered by "I know this" (R-58, before
   * R-274) rather than a learn pass: a subset of `tracked`. R-151 counts
   * such a move as skipped until its Review is first graded.
   */
  readonly skippedLearnPass: ReadonlySet<string>;
  /** The player's session size, already parsed (R-62). */
  readonly limits: QueueLimits;
}

type Held = Pick<TrainingDay, 'repertoires' | 'reviews'>;

/**
 * Practice (R-320): the tracked moves of a scope, any time. Test
 * (R-321): every own move of a scope, a self-test that changes nothing.
 */
export type TrainingMode = 'review' | 'learn' | 'practice' | 'test';

/** The screen training opens on (docs/design/training-screen.md, States). */
export type StartState =
  /** Learn: something to drill, the limit reached or nothing left. */
  | LearnStart
  /** No repertoire holds a move of the player's side: nothing to train. */
  | { readonly kind: 'noMoves' }
  /** Review with nothing due; `toLearn` new moves a learn session would teach now. */
  | { readonly kind: 'nothingDue'; readonly toLearn: number }
  /** Practice with no tracked move in its scope: every move there is still to learn. */
  | { readonly kind: 'nothingTracked' };

/** What a page shows before training starts (U1-M1-3). */
export interface TrainingCounts {
  /** Every Review due now across the active repertoires, not cut at a session. */
  readonly due: number;
}

/** Where the active repertoires stand (the Done state's progress bar). */
export interface TrainingProgress {
  /** Held own moves with a Review, the due ones included. */
  readonly reviewed: number;
  /** Of those, the ones due now. */
  readonly due: number;
  /** Held own moves without a Review, whatever the allowance. */
  readonly toLearn: number;
  /** The earliest Review due after now, or null when none is. */
  readonly nextDue: Date | null;
}

/** Where the player's day stands once a session is over (#319). */
export type DayStanding =
  /** Moves due now that the session left: the session can go on (R-62). */
  | { readonly kind: 'due'; readonly count: number }
  /** Moves are due but today's Review budget is spent: they wait (R-300). */
  | { readonly kind: 'budgetSpent'; readonly count: number }
  /** Nothing due now, but a move comes back before the day ends (R-78). */
  | { readonly kind: 'laterToday'; readonly next: Date }
  /** Nothing comes back today; `next` is the first review after it, if any. */
  | { readonly kind: 'dayDone'; readonly next: Date | null };

/**
 * Where the day stands, by the repertoires' `progress` and the end of the
 * player's day: moves still due now are a "continue", a move coming back
 * before `dayEnd` is named with its time, and otherwise today's review is
 * done.
 */
export function dayStanding(
  progress: Pick<TrainingProgress, 'due' | 'nextDue'>,
  dayEnd: Date,
  reviewsLeft = Infinity,
): DayStanding {
  const { due, nextDue } = progress;
  if (due > 0 && reviewsLeft <= 0) return { kind: 'budgetSpent', count: due };
  if (due > 0) return { kind: 'due', count: due };
  if (nextDue !== null && nextDue.getTime() < dayEnd.getTime())
    return { kind: 'laterToday', next: nextDue };
  return { kind: 'dayDone', next: nextDue };
}

/** The keys of the moves training holds (`heldMoves`). */
const heldMoveKeys = (repertoires: TrainingDay['repertoires']): string[] =>
  heldMoves(repertoires).map((m) => m.key);

/** The Reviews of the moves training holds. */
function heldReviews(day: Held): ReviewState[] {
  return heldMoveKeys(day.repertoires).flatMap((key) => {
    const review = day.reviews.get(key);
    return review === undefined ? [] : [review];
  });
}

/**
 * How many Reviews are due at `now` across the active repertoires, each key
 * once and not cut at a session size: the moves `dueReviews` offers before
 * its cap.
 */
export const dueCount = (day: Held, now: Date): number =>
  heldReviews(day).filter((r) => isDue(r, now)).length;

/** The earliest Review of the active repertoires due after `now`, or null. */
export function nextDue(day: Held, now: Date): Date | null {
  const later = heldReviews(day)
    .filter((r) => !isDue(r, now))
    .map((r) => r.fsrs.due.getTime());
  return later.length === 0 ? null : new Date(Math.min(...later));
}

/** One repertoire's Reviews due now, as home lists them (R-207). */
export interface RepertoireDue {
  readonly repertoireId: string;
  /** What a review of it alone asks before its session cap: shared moves count in each. */
  readonly due: number;
}

/** Any day, or part of one, that names its repertoires. */
type Narrowable = Pick<TrainingDay, 'repertoires' | 'focus'>;

/** `D` with only one repertoire, and a focus only when it names that one. */
type Narrowed<D extends Narrowable> = Omit<D, 'focus'> & Narrowable;

/**
 * `day` narrowed to one repertoire: what training that repertoire alone
 * (its page, its row on Today) reads. Everything else the day holds (the
 * Reviews, tracked keys, the Allowance, open variations, limits) stays the
 * day's, kept by repertoire id, so moves shared with other repertoires
 * count as they do for the whole day and the repertoire keeps its own
 * allowance and open variation (R-269, R-270). The focus stays only when it
 * names this repertoire. An id the day does not hold narrows to no
 * repertoire: nothing due, nothing left to learn.
 */
export function repertoireDay<D extends Narrowable>(
  day: D,
  repertoireId: string,
): Narrowed<D> {
  const { focus, ...rest } = day;
  const repertoires = day.repertoires.filter((r) => r.id === repertoireId);
  return focus?.repertoireId === repertoireId
    ? { ...rest, repertoires, focus }
    : { ...rest, repertoires };
}

/** The Reviews of one repertoire due at `now`, as a review of it alone counts them. */
const dueIn = (day: Held, repertoireId: string, now: Date): ReviewState[] =>
  heldReviews(repertoireDay(day, repertoireId)).filter((r) => isDue(r, now));

/**
 * The active repertoires with Reviews due at `now`, each counted as a
 * review of it alone counts them (R-142, R-207), the most urgent first: by
 * its earliest due Review, as the session orders them, then learn order.
 */
export function dueByRepertoire(day: Held, now: Date): RepertoireDue[] {
  return day.repertoires
    .map((repertoire, order) => {
      const due = dueIn(day, repertoire.id, now);
      const first = Math.min(...due.map((r) => r.fsrs.due.getTime()));
      return { repertoireId: repertoire.id, due: due.length, first, order };
    })
    .filter((r) => r.due > 0)
    .sort((a, b) => a.first - b.first || a.order - b.order)
    .map(({ repertoireId, due }) => ({ repertoireId, due }));
}

/** The progress over the own moves the active repertoires hold. */
export function trainingProgress(day: Held, now: Date): TrainingProgress {
  const reviewed = heldReviews(day).length;
  return {
    reviewed,
    due: dueCount(day, now),
    toLearn: heldMoveKeys(day.repertoires).length - reviewed,
    nextDue: nextDue(day, now),
  };
}

/** What a review session reads of a day: its moves, Reviews, limits and games. */
type ReviewDay = Pick<
  TrainingDay,
  'repertoires' | 'reviews' | 'limits' | 'priority'
>;

/**
 * The Reviews a session asks at `now`: due ones up to the session size, in
 * the queue's order (R-315, R-300). The limits were parsed with the
 * player's settings, so limits out of range are a programmer error, not a
 * refusal.
 */
export function dueReviews(day: ReviewDay, now: Date): readonly QueueItem[] {
  const queue = buildQueue(day, now, day.limits);
  if (!queue.ok) throw new Error(`training limits: ${queue.refusal.limit}`);
  return queue.value.reviews;
}

/**
 * Of the Reviews a session asks at `now`, how many come from the player's
 * games (R-315): a real-game mistake, or a position their games reached.
 * What Today's hero says.
 */
export const fromGamesCount = (day: ReviewDay, now: Date): number =>
  dueReviews(day, now).filter((item) =>
    fromGames(day.priority ?? NO_PRIORITY, item.key),
  ).length;

/** A move learned in the browser whose result the snapshot may not hold yet. */
export interface TrackedMove {
  readonly key: string;
  /** The repertoire whose learn pass taught it. */
  readonly repertoireId: string;
  /**
   * The variation whose learn pass taught it: the first one learned opens it
   * (R-270); undefined from a tab that names none, which opens nothing.
   */
  readonly variationId: string | undefined;
  /** When it was learned: its Review starts then. */
  readonly at: Date;
}

/** `learned` without the keys `tracked` holds, each key once, first kept. */
function untracked(
  learned: readonly TrackedMove[],
  tracked: ReadonlySet<string>,
): TrackedMove[] {
  const byKey = new Map<string, TrackedMove>();
  for (const move of learned) {
    if (!tracked.has(move.key) && !byKey.has(move.key))
      byKey.set(move.key, move);
  }
  return [...byKey.values()];
}

/** The graph of the day's repertoire `repertoireId`, if the day holds it. */
const graphIn =
  (day: TrainingDay) =>
  (repertoireId: string): RepertoireGraph | undefined =>
    day.repertoires.find((r) => r.id === repertoireId)?.graph;

/**
 * The variation learning `move` opens (`variationOpenedBy`, as recording it
 * does on the server); else null. `tracked` already holds the move.
 */
function opened(
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
  open: ReadonlyMap<string, string>,
  tracked: ReadonlySet<string>,
  move: TrackedMove,
): string | null {
  const { variationId, repertoireId, key } = move;
  const graph = graphOf(repertoireId);
  if (variationId === undefined || graph === undefined) return null;
  return variationOpenedBy({
    graph,
    repertoireId,
    open,
    tracked,
    variationId,
    moveKey: key,
  }).start;
}

/**
 * `day` caught up with moves learned since its snapshot was read (decision
 * 2), in the order they were learned: each is tracked, and one that opens
 * its variation (`opened`, R-270) makes it the open variation and, when
 * learned at or after `dayStart` (R-146; an `at` in the future too), uses
 * one of its repertoire's variations today (R-269). Then every open variation
 * that now reads complete closes, whichever repertoire taught its last
 * moves (`completedOpenVariations`, as the server does, R-271). Its Review
 * is seeded as `startReview(key, at)` only, so the plan and counts see it:
 * callers must not read it as the move's real FSRS state, which is the
 * server's once the result is posted. A move the snapshot already tracks
 * changes nothing; with none left, `day` itself is returned.
 */
export function withTracked(
  day: TrainingDay,
  learned: readonly TrackedMove[],
  dayStart: Date,
): TrainingDay {
  const fresh = untracked(learned, day.tracked);
  if (fresh.length === 0) return day;
  const reviews = new Map(day.reviews);
  const tracked = new Set(day.tracked);
  const openVariations = new Map(day.openVariations);
  const graphOf = graphIn(day);
  let { allowance } = day;
  for (const move of fresh) {
    reviews.set(move.key, startReview(move.key, move.at));
    tracked.add(move.key);
    const variationId = opened(graphOf, openVariations, tracked, move);
    if (variationId === null) continue;
    openVariations.set(move.repertoireId, variationId);
    if (move.at.getTime() >= dayStart.getTime())
      allowance = withStarted(allowance, move.repertoireId);
  }
  for (const repertoireId of completedOpenVariations(
    openVariations,
    graphOf,
    tracked,
  ))
    openVariations.delete(repertoireId);
  return { ...day, reviews, tracked, openVariations, allowance };
}

/** The due count of `day` at `now`. */
export const trainingCounts = (
  day: TrainingDay,
  now: Date,
): TrainingCounts => ({ due: dueCount(day, now) });

/**
 * What training opens on for `mode` at `now`. A paused repertoire still
 * holds its moves, so it is not "no moves", but it offers nothing to drill;
 * a self-test over no active own move has no moves to test (R-321).
 */
export function startState(
  day: TrainingDay,
  mode: TrainingMode,
  now: Date,
): StartState {
  if (walkedMoves(day.repertoires).length === 0) return { kind: 'noMoves' };
  if (mode === 'learn') return learnStart(day);
  if (mode === 'test')
    return selfTestItems(day).length > 0
      ? { kind: 'drill' }
      : { kind: 'noMoves' };
  if (mode === 'practice')
    return practiceItems(day).length > 0
      ? { kind: 'drill' }
      : { kind: 'nothingTracked' };
  return dueCount(day, now) > 0
    ? { kind: 'drill' }
    : { kind: 'nothingDue', toLearn: toLearnCount(day) };
}
