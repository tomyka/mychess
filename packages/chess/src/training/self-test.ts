/**
 * Self-test (R-321, #514): a Player's own check of a repertoire, or one
 * variation of it, before a game. It asks every own-side move of the
 * scope, learned or not, in line order, each key once; the review session
 * asks them in its test mode, which grades, emits and repeats nothing. At
 * the end the Player gets a score and the moves they missed.
 */
import { totalMoves, type ProgressCounts } from './coach-progress';
import { linesTo, type LineTo } from './line-to';
import { scopeItems, type PracticeDay } from './practice';
import type { QueueItem } from './queue';
import type { ReviewSessionState } from './review-session';
import type { TrainingRepertoire } from './scope';
import { movesThrough } from './through';
import type { Side } from '../repertoire/graph';

/** What a self-test reads of a training day: no Review, as nothing is graded. */
export type SelfTestDay = Omit<PracticeDay, 'reviews'>;

/**
 * The moves a self-test asks: every player move of the scope's active
 * repertoires, or of its focused variation, tracked or not, each key once
 * in line order. A paused assignment has nothing to test, as with
 * Practice (R-46). With `through`, only the moves on a line through one
 * of those positions: the moves leading to it and every continuation.
 */
export function selfTestItems(
  day: SelfTestDay,
  through?: ReadonlySet<string>,
): QueueItem[] {
  if (through === undefined) return scopeItems(day, () => true);
  const active = day.repertoires.filter((r) => !r.paused);
  const asked = movesThrough(
    active.map((r) => r.graph),
    through,
  );
  return scopeItems(day, (key) => asked.has(key));
}

/**
 * The moves a prep check asks (R-326): the self-test of the Player's
 * repertoires of `side` through the meeting points `meetings`, the whole
 * repertoires and not one focused variation.
 */
export const prepCheckItems = (
  day: SelfTestDay,
  side: Side,
  meetings: ReadonlySet<string>,
): QueueItem[] =>
  selfTestItems(
    { repertoires: day.repertoires.filter((r) => r.graph.side === side) },
    meetings,
  );

/** Whether a scope with these counts has an own move to test, tracked or not (R-321). */
export const canSelfTest = (counts: ProgressCounts): boolean =>
  totalMoves(counts) > 0;

/** A move missed in a self-test, with the line that leads to it. */
export interface MissedMove {
  readonly item: QueueItem;
  /** From the variation's root; the missed move is last. */
  readonly line: LineTo;
}

/** How a self-test went: "`right` of `answered` right", and what was missed. */
export interface SelfTestScore {
  /** Moves answered right first time: no wrong move, no hint. */
  readonly right: number;
  /** Moves answered, of those asked; a session ended early answers fewer. */
  readonly answered: number;
  /** The moves answered wrong or with a hint, in the order they were asked. */
  readonly missed: readonly MissedMove[];
}

/** The line to each move of `repertoires`, by repertoire id and move key. */
function lineFinder(
  repertoires: readonly TrainingRepertoire[],
): (item: QueueItem) => LineTo | undefined {
  const lines = new Map(repertoires.map((r) => [r.id, linesTo(r.graph)]));
  return (item) => lines.get(item.repertoireId)?.get(item.key);
}

/**
 * The score of a self-test session so far, each move by its first answer;
 * a missed move no repertoire holds any more is left out of the list.
 */
export function selfTestScore(
  session: Pick<ReviewSessionState, 'order' | 'outcomes'>,
  repertoires: readonly TrainingRepertoire[],
): SelfTestScore {
  const lineOf = lineFinder(repertoires);
  const outcomes = [...session.outcomes.values()];
  const missed = session.order
    .filter((item) => {
      const outcome = session.outcomes.get(item.key);
      return outcome !== undefined && outcome !== 'pass';
    })
    .flatMap((item) => {
      const line = lineOf(item);
      return line === undefined ? [] : [{ item, line }];
    });
  return {
    right: outcomes.filter((o) => o === 'pass').length,
    answered: outcomes.length,
    missed,
  };
}
