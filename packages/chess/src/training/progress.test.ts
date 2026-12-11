import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  emptyGraph,
  moveKey,
  playerKeys,
  type RepertoireGraph,
} from '../repertoire/graph';
import { allTracked, MASTERY_RETENTION } from './progress';
import {
  DAY_MS,
  grade,
  retrievability,
  startReview,
  type ReviewState,
} from './schedule';
import { mastered, type Scope, type TrackedReview } from './training';

const now = new Date('2026-10-16T08:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
const fresh = (key: string): ReviewState => startReview(key, daysAgo(0.5));
const moves = (...keys: string[]): Scope => ({ kind: 'moves', keys });

function graphOf(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}
const italian = graphOf('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 *');

describe('thresholds', () => {
  it('match R-56', () => {
    expect(MASTERY_RETENTION).toBe(0.9);
  });
});

/** Tracked as a learn pass (not "I know this"). */
const viaLearn = (review: ReviewState): TrackedReview => ({
  review,
  knownWithoutLearning: false,
});
const tracked = (
  ...entries: (readonly [string, ReviewState])[]
): Map<string, TrackedReview> =>
  new Map(entries.map(([key, review]) => [key, viaLearn(review)]));
/** Its Review never due, so only recall decides (R-178's second half). */
const neverDue = (review: ReviewState): ReviewState => ({
  ...review,
  fsrs: { ...review.fsrs, due: new Date(now.getTime() + 1000 * DAY_MS) },
});

describe('mastered (R-56, R-178)', () => {
  it('needs every key learned with recall of at least 0.9 (R-182)', () => {
    const reviews = tracked(['a', fresh('a')], ['b', fresh('b')]);
    expect(mastered(moves('a', 'b'), reviews, now)).toBe(true);
    expect(mastered(moves('a', 'b', 'c'), reviews, now)).toBe(false);
  });

  it('is false for no keys: nothing to master is not mastered', () => {
    expect(mastered(moves(), tracked(['a', fresh('a')]), now)).toBe(false);
  });

  it('is broken by a due move, whatever its recall, until it is reviewed (R-182)', () => {
    // Learned 25 hours ago: due since an hour (R-58), recall still high.
    const learnedAt = new Date(now.getTime() - 25 * 3_600_000);
    const due = startReview('a', learnedAt);
    expect(retrievability(due, now)).toBeGreaterThanOrEqual(MASTERY_RETENTION);
    expect(mastered(moves('a'), tracked(['a', due]), now)).toBe(false);
    const reviewed = grade(due, 'pass', now);
    expect(mastered(moves('a'), tracked(['a', reviewed]), now)).toBe(true);
  });

  it('counts a skipped move only after its first review', () => {
    const skipped = startReview('a', daysAgo(0.5));
    const known = (review: ReviewState) =>
      new Map([['a', { review, knownWithoutLearning: true }]]);
    expect(mastered(moves('a'), known(skipped), now)).toBe(false);
    const firstReview = grade(skipped, 'pass', daysAgo(0.25));
    expect(mastered(moves('a'), known(firstReview), now)).toBe(true);
  });

  it('stays mastered until recall drops below the threshold', () => {
    const review = neverDue(fresh('a'));
    // Find the first whole hour at which recall drops below the threshold.
    let at = now;
    while (retrievability(review, at) >= MASTERY_RETENTION) {
      at = new Date(at.getTime() + 3_600_000);
    }
    const last = new Date(at.getTime() - 3_600_000);
    const reviews = tracked(['a', review]);
    expect(mastered(moves('a'), reviews, last)).toBe(true);
    expect(mastered(moves('a'), reviews, at)).toBe(false);
  });
});

describe('allTracked (R-129, R-181)', () => {
  const keys = playerKeys(italian);

  it('is true when every player move is tracked, opponent moves aside', () => {
    expect(keys).toHaveLength(5);
    expect(allTracked(italian, new Set(keys))).toBe(true);
  });

  it('is false when one player move is not tracked', () => {
    expect(allTracked(italian, new Set(keys.slice(1)))).toBe(false);
    expect(allTracked(italian, new Set(keys.slice(0, -1)))).toBe(false);
  });

  it('is false when only opponent moves are tracked', () => {
    const opponent = italian.moves
      .filter((m) => !keys.includes(moveKey(m.from, m.san)))
      .map((m) => moveKey(m.from, m.san));
    expect(allTracked(italian, new Set(opponent))).toBe(false);
  });

  it('is true for a repertoire with no player moves (nothing to track)', () => {
    expect(allTracked(emptyGraph('white'), new Set())).toBe(true);
  });

  it('ignores tracked keys the repertoire does not hold', () => {
    expect(allTracked(italian, new Set([...keys, 'x|y']))).toBe(true);
  });
});
