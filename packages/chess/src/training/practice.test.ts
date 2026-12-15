// Practice (R-320, #504): the tracked moves of a scope in line order, asked
// by the review session in its practice mode.
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  isPlayerMove,
  moveKey,
  type RepertoireGraph,
} from '../repertoire/graph';
import { allowanceOf } from './allowance';
import { canPractise, practiceItems } from './practice';
import {
  answerReview,
  hintReview,
  nextReview,
  reviewProgress,
  startReviewSession,
  type ReviewSessionState,
} from './review-session';
import { DAY_MS, isDue, startReview, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import { startState, type TrainingDay } from './training-day';

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Two variations; the second shares 1. e4 and 2. Nf3 with the first.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 *\n\n1. e4 e5 2. Nf3 d6 3. d4 *',
);
const keyOf = (san: string): string => {
  const m = italian.moves.find(
    (x) => x.san === san && isPlayerMove(italian, x),
  );
  if (m === undefined) throw new Error(san);
  return moveKey(m.from, m.san);
};
const rep = (paused = false): TrainingRepertoire => ({
  id: 'r',
  graph: italian,
  paused,
});

const NOW = new Date('2026-12-15T10:00:00Z');
const DAY_END = new Date('2026-12-15T22:00:00Z');
/** Learned two days ago: due tomorrow, nothing due now. */
const learned = (key: string): ReviewState =>
  startReview(key, new Date(NOW.getTime() - DAY_MS / 2));

const reviewsOf = (sans: readonly string[]) =>
  new Map(sans.map((san) => [keyOf(san), learned(keyOf(san))]));

const sansOf = (day: Parameters<typeof practiceItems>[0]) =>
  practiceItems(day).map((i) => i.san);

describe('practiceItems', () => {
  it('asks the tracked moves of every variation in line order, each once, untracked ones left to learning', () => {
    const reviews = reviewsOf(['e4', 'Bc4', 'd4']);
    expect(sansOf({ repertoires: [rep()], reviews })).toEqual([
      'e4',
      'Bc4',
      'd4',
    ]);
  });
  it('asks only the focused variation of the focused repertoire', () => {
    const reviews = reviewsOf(['e4', 'Nf3', 'Bc4', 'd4']);
    const scotch = italian.variations[1]?.id ?? '';
    const focus = { repertoireId: 'r', variationId: scotch };
    expect(sansOf({ repertoires: [rep()], reviews, focus })).toEqual([
      'e4',
      'Nf3',
      'd4',
    ]);
    const elsewhere = { repertoireId: 'other', variationId: scotch };
    expect(
      sansOf({ repertoires: [rep()], reviews, focus: elsewhere }),
    ).toHaveLength(4);
  });
  it('asks nothing of a paused assignment (R-46)', () => {
    expect(
      practiceItems({ repertoires: [rep(true)], reviews: reviewsOf(['e4']) }),
    ).toEqual([]);
  });
});

describe('canPractise', () => {
  it('needs a learned, due or skipped move', () => {
    const none = { notStarted: 3, skipped: 0, due: 0, learned: 0 };
    expect(canPractise(none)).toBe(false);
    expect(canPractise({ ...none, learned: 1 })).toBe(true);
    expect(canPractise({ ...none, due: 1 })).toBe(true);
    expect(canPractise({ ...none, skipped: 1 })).toBe(true);
  });
});

describe('practice start (R-320)', () => {
  const day = (reviews: ReadonlyMap<string, ReviewState>): TrainingDay => ({
    repertoires: [rep()],
    reviews,
    tracked: new Set(reviews.keys()),
    skippedLearnPass: new Set(),
    allowance: allowanceOf({ variationsPerDay: 0 }),
    openVariations: new Map(),
    limits: { reviews: 0 },
  });
  it('drills with nothing due and no budget left, and says when nothing is tracked', () => {
    expect(startState(day(reviewsOf(['e4'])), 'practice', NOW)).toEqual({
      kind: 'drill',
    });
    expect(startState(day(new Map()), 'practice', NOW)).toEqual({
      kind: 'nothingTracked',
    });
  });
});

describe('a practice session (R-320)', () => {
  const reviews = reviewsOf(['e4', 'Bc4', 'd4']);
  const start = (): ReviewSessionState =>
    startReviewSession(
      practiceItems({ repertoires: [rep()], reviews }),
      [rep()],
      { size: null, dayEnd: DAY_END, mode: 'practice' },
    );
  const clock = (now: Date) => ({ now, reviews });

  it('checks a right answer but grades nothing: no result, no Review change', () => {
    const t = answerReview(start(), 'e4', clock(NOW));
    expect(t.state.phase).toBe('correct');
    expect(t.emit).toBeNull();
    expect(t.state.repeats).toEqual([]);
    expect(reviewProgress(t.state)).toEqual({ done: 1, total: 3 });
  });
  it('grades a miss as the review Lapse, due now, and repeats it once', () => {
    const wrong = answerReview(start(), 'd4', clock(NOW));
    expect(wrong.state.phase).toBe('replay');
    expect(wrong.emit).toMatchObject({
      key: keyOf('e4'),
      outcome: 'lapse',
      practice: true,
    });
    const review = wrong.emit?.review;
    expect(review?.fsrs.due).toEqual(NOW);
    expect(review?.lapses).toEqual([NOW]);
    expect(review && isDue(review, NOW)).toBe(true);
    expect(wrong.state.repeats.map((r) => r.item.san)).toEqual(['e4']);
    expect(wrong.state.repeats[0]?.due.getTime()).toBeGreaterThan(
      NOW.getTime(),
    );
  });
  it('a hint is a miss too (R-61)', () => {
    const hinted = hintReview(start(), clock(NOW));
    expect(hinted.emit).toMatchObject({ outcome: 'hint', practice: true });
    expect(hinted.emit?.review?.fsrs.due).toEqual(NOW);
  });
  it('asks every tracked move in line order, a miss once more, with no size limit', () => {
    let s = start();
    const asks: string[] = [];
    const emitted: string[] = [];
    let minute = 0;
    while (s.current !== null && asks.length < 10) {
      const now = new Date(NOW.getTime() + minute * 60_000);
      const san = s.current.item.san;
      asks.push(`${san}${s.current.repeat ? '*' : ''}`);
      const miss = san === 'Bc4' && !s.current.repeat;
      const first = answerReview(s, miss ? 'a3' : san, clock(now));
      if (first.emit !== null) emitted.push(`${san} ${first.emit.outcome}`);
      const right = miss
        ? answerReview(first.state, san, clock(now)).state
        : first.state;
      minute += 1;
      s = nextReview(right, [rep()], new Date(NOW.getTime() + minute * 60_000));
    }
    expect(asks).toEqual(['e4', 'Bc4', 'd4', 'Bc4*']);
    expect(emitted).toEqual(['Bc4 lapse']);
    expect(reviewProgress(s)).toEqual({ done: 3, total: 3 });
  });
});
