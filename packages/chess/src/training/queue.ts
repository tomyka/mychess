/**
 * The review queue (R-53, R-62): Due Reviews across every active
 * repertoire. A move held by several repertoires or variations has one
 * Review, so it is offered once. New moves are the learn plan's
 * (`learn-plan.ts`), each within its repertoire's allowance (R-238).
 */
import {
  isPlayerMove,
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import type { Result } from '../result';
import {
  byRank,
  NO_PRIORITY,
  priorityRank,
  type PriorityRank,
  type ReviewPriority,
} from './game-priority';
import { isDue, retrievability, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';

/**
 * R-300: how many Reviews the player may still do today: the daily review
 * budget less what they already reviewed today. New moves a day are the
 * Allowance's (`allowance.ts`).
 */
export interface QueueLimits {
  /** Reviews left today: a whole number from 0 to 100. */
  readonly reviews: number;
}

/** R-62: the default budget, 20 Reviews a day. */
export const QUEUE_LIMITS = { reviews: 20 } as const satisfies QueueLimits;

/**
 * R-300: the limits of a review over any scope (Today's or one
 * repertoire's): the player's daily `budget` less the `reviewedToday`,
 * never below none. This reverses R-278: a review of one repertoire is cut
 * at the budget too.
 */
export const reviewLimits = (
  budget: number,
  reviewedToday: number,
): QueueLimits => ({ reviews: Math.max(0, budget - reviewedToday) });

/** R-300: the range of a limit: none left up to the largest budget. */
const SESSION_REVIEWS = { min: 0, max: 100 } as const;

/** A limit out of range; `limit` names which one. */
export interface QueueRefusal {
  readonly reason: 'queue.invalidLimit';
  readonly limit: keyof QueueLimits;
}

export interface QueueInput {
  readonly repertoires: readonly TrainingRepertoire[];
  /**
   * The player's Reviews by review key. A Lapse's repeat within minutes
   * (R-78) is the review session's own (`nextReview`); the queue offers a
   * Review graded earlier again once it is Due.
   */
  readonly reviews: ReadonlyMap<string, ReviewState>;
  /**
   * What the player's real games say (R-315); absent or empty, the order
   * is R-300's.
   */
  readonly priority?: ReviewPriority;
}

export interface QueueItem {
  readonly key: string;
  readonly repertoireId: string;
  readonly fromKey: string;
  readonly san: string;
}

export interface Queue {
  /**
   * Due Reviews in R-315's order: real-game mistakes, then moves whose
   * position came up in the player's games, then the rest, the most at
   * risk of being forgotten first among equals (R-300).
   */
  readonly reviews: readonly QueueItem[];
}

/**
 * The player moves of every variation in line order: depth first from the root,
 * children in insertion order, each move of a variation once (the variation walk),
 * so a transposing variation costs its size, not its number of lines.
 */
function playerMoves(graph: RepertoireGraph): RepertoireMove[] {
  const walks = variationWalks(graph);
  return graph.variations
    .flatMap((c) => walks(c.id).moves())
    .filter((m) => isPlayerMove(graph, m));
}

interface Due {
  readonly item: QueueItem;
  readonly rank: PriorityRank;
  readonly due: number;
  readonly recall: number;
}

/** R-315's order: by rank, then the lowest retrievability, then the earliest due. */
const byPriority = (a: Due, b: Due): number =>
  byRank(a.rank, b.rank) || a.recall - b.recall || a.due - b.due;

/**
 * The moves training holds: every player move a variation walk of the
 * repertoires not paused reaches, each key once, named by the first
 * repertoire that holds it. Paused repertoires (R-46) hold none. The one
 * definition of a held move that the queue and the training day read.
 */
export const heldMoves = (
  repertoires: readonly TrainingRepertoire[],
): QueueItem[] => walkedMoves(repertoires.filter((r) => !r.paused));

/** Every player move the repertoires' variation walks reach, each key once. */
export function walkedMoves(
  repertoires: readonly TrainingRepertoire[],
): QueueItem[] {
  const seen = new Set<string>();
  const items: QueueItem[] = [];
  for (const r of repertoires) {
    for (const m of playerMoves(r.graph)) {
      const key = moveKey(m.from, m.san);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ key, repertoireId: r.id, fromKey: m.from, san: m.san });
    }
  }
  return items;
}

/** The Review of `key` if it is due at `now`. */
function dueAt(
  reviews: ReadonlyMap<string, ReviewState>,
  key: string,
  now: Date,
): ReviewState | undefined {
  const review = reviews.get(key);
  return review !== undefined && isDue(review, now) ? review : undefined;
}

/** Which limit, if any, is out of the range R-62 allows. */
function invalidLimit({ reviews }: QueueLimits): keyof QueueLimits | null {
  return Number.isInteger(reviews) &&
    reviews >= SESSION_REVIEWS.min &&
    reviews <= SESSION_REVIEWS.max
    ? null
    : 'reviews';
}

/**
 * The queue at `now`: up to `limits.reviews` Due Reviews in R-315's order
 * (`priorityRank`), the lowest retrievability first and the earliest due
 * among equals (R-300); a move several repertoires hold is named by the
 * first that holds it (`heldMoves`). Refuses limits out of range rather
 * than clamping them.
 */
export function buildQueue(
  input: QueueInput,
  now: Date,
  limits: QueueLimits = QUEUE_LIMITS,
): Result<Queue, QueueRefusal> {
  const limit = invalidLimit(limits);
  if (limit !== null) {
    return { ok: false, refusal: { reason: 'queue.invalidLimit', limit } };
  }
  const priority = input.priority ?? NO_PRIORITY;
  const due: Due[] = [];
  for (const item of heldMoves(input.repertoires)) {
    const review = dueAt(input.reviews, item.key, now);
    if (review !== undefined)
      due.push({
        item,
        rank: priorityRank(priority, item.key),
        due: review.fsrs.due.getTime(),
        recall: retrievability(review, now),
      });
  }
  return {
    ok: true,
    value: {
      reviews: due
        .sort(byPriority)
        .slice(0, limits.reviews)
        .map((d) => d.item),
    },
  };
}
