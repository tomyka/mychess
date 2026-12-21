// Self-test (R-321, #514): every own move of a scope in line order, asked
// by the review session in its test mode, which changes nothing.
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  isPlayerMove,
  moveKey,
  type RepertoireGraph,
} from '../repertoire/graph';
import { allowanceOf } from './allowance';
import {
  answerReview,
  endReviewSession,
  hintReview,
  nextReview,
  reviewProgress,
  startReviewSession,
  type ReviewSessionState,
} from './review-session';
import { DAY_MS, startReview, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import {
  canSelfTest,
  selfTestItems,
  selfTestScore,
  type SelfTestDay,
} from './self-test';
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
const rep = (paused = false, id = 'r'): TrainingRepertoire => ({
  id,
  graph: italian,
  paused,
});

const NOW = new Date('2026-12-21T10:00:00Z');
const DAY_END = new Date('2026-12-21T22:00:00Z');
/** Learned half a day ago: nothing due now. */
const learned = (key: string): ReviewState =>
  startReview(key, new Date(NOW.getTime() - DAY_MS / 2));

const sansOf = (day: SelfTestDay) => selfTestItems(day).map((i) => i.san);

describe('selfTestItems (R-321)', () => {
  it('asks every own move of every variation, tracked or not, in line order, each key once', () => {
    expect(sansOf({ repertoires: [rep()] })).toEqual([
      'e4',
      'Nf3',
      'Bc4',
      'd4',
    ]);
  });
  it('asks a key shared by two repertoires once, in the first', () => {
    const items = selfTestItems({ repertoires: [rep(), rep(false, 'r2')] });
    expect(items.map((i) => `${i.repertoireId} ${i.san}`)).toEqual([
      'r e4',
      'r Nf3',
      'r Bc4',
      'r d4',
    ]);
  });
  it('asks only the focused variation of the focused repertoire', () => {
    const scotch = italian.variations[1]?.id ?? '';
    const focus = { repertoireId: 'r', variationId: scotch };
    expect(sansOf({ repertoires: [rep()], focus })).toEqual([
      'e4',
      'Nf3',
      'd4',
    ]);
    const elsewhere = { repertoireId: 'other', variationId: scotch };
    expect(sansOf({ repertoires: [rep()], focus: elsewhere })).toHaveLength(4);
  });
  it('has nothing to test in a paused assignment (R-46)', () => {
    expect(selfTestItems({ repertoires: [rep(true)] })).toEqual([]);
  });
});

describe('canSelfTest (R-321)', () => {
  it('needs an own move in any state, learned or not', () => {
    const none = { notStarted: 0, skipped: 0, due: 0, learned: 0 };
    expect(canSelfTest(none)).toBe(false);
    expect(canSelfTest({ ...none, notStarted: 1 })).toBe(true);
    expect(canSelfTest({ ...none, learned: 1 })).toBe(true);
  });
});

describe('self-test start (R-321)', () => {
  const day = (repertoires: TrainingRepertoire[]): TrainingDay => ({
    repertoires,
    reviews: new Map(),
    tracked: new Set(),
    skippedLearnPass: new Set(),
    allowance: allowanceOf({ variationsPerDay: 0 }),
    openVariations: new Map(),
    limits: { reviews: 0 },
  });
  it('drills with nothing learned, nothing due and no budget left', () => {
    expect(startState(day([rep()]), 'test', NOW)).toEqual({ kind: 'drill' });
  });
  it('has no moves to test without an active own move', () => {
    expect(startState(day([rep(true)]), 'test', NOW)).toEqual({
      kind: 'noMoves',
    });
    // White's moves only, in a repertoire for Black.
    const black = importPgn('1. e4 *', 'black');
    if (!black.ok) throw new Error(black.refusal.reason);
    const none = { id: 'b', graph: black.value.graph, paused: false };
    expect(startState(day([none]), 'test', NOW)).toEqual({ kind: 'noMoves' });
  });
});

describe('a self-test session (R-321)', () => {
  // Only some moves are tracked: the test asks the others too.
  const reviews = new Map([[keyOf('e4'), learned(keyOf('e4'))]]);
  const clock = (now: Date) => ({ now, reviews });
  const start = (): ReviewSessionState =>
    startReviewSession(selfTestItems({ repertoires: [rep()] }), [rep()], {
      size: null,
      dayEnd: DAY_END,
      mode: 'test',
    });

  it('checks a right answer and emits nothing', () => {
    const t = answerReview(start(), 'e4', clock(NOW));
    expect(t.state.phase).toBe('correct');
    expect(t.emit).toBeNull();
    expect(reviewProgress(t.state)).toEqual({ done: 1, total: 4 });
  });
  it('shows the arrow after a miss, emits nothing and owes no repeat', () => {
    const wrong = answerReview(start(), 'd4', clock(NOW));
    expect(wrong.state.phase).toBe('replay');
    expect(wrong.emit).toBeNull();
    expect(wrong.state.repeats).toEqual([]);
    const replayed = answerReview(wrong.state, 'e4', clock(NOW));
    expect(replayed.state.phase).toBe('correct');
    expect(replayed.emit).toBeNull();
  });
  it('takes a hint as a miss, emitting nothing', () => {
    const hinted = hintReview(start(), clock(NOW));
    expect(hinted.emit).toBeNull();
    expect(hinted.state.repeats).toEqual([]);
    expect(selfTestScore(hinted.state, [rep()]).missed).toHaveLength(1);
  });
  it('asks every move once in line order, a miss not again, and scores first answers', () => {
    let s = start();
    const asks: string[] = [];
    let minute = 0;
    while (s.current !== null && asks.length < 10) {
      const now = new Date(NOW.getTime() + minute * 60_000);
      const san = s.current.item.san;
      asks.push(`${san}${s.current.repeat ? '*' : ''}`);
      const miss = san === 'Bc4';
      const first = answerReview(s, miss ? 'a3' : san, clock(now));
      expect(first.emit).toBeNull();
      const right = miss
        ? answerReview(first.state, san, clock(now)).state
        : first.state;
      minute += 1;
      s = nextReview(right, [rep()], new Date(NOW.getTime() + minute * 60_000));
    }
    expect(asks).toEqual(['e4', 'Nf3', 'Bc4', 'd4']);
    expect(reviewProgress(s)).toEqual({ done: 4, total: 4 });
    const score = selfTestScore(s, [rep()]);
    expect(score.right).toBe(3);
    expect(score.answered).toBe(4);
    expect(score.missed.map((m) => m.item.san)).toEqual(['Bc4']);
    expect(score.missed[0]?.line.moves.map((m) => m.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
    ]);
  });
  it('ends early: nothing more is asked and only the answered moves score', () => {
    const answered = answerReview(start(), 'e4', clock(NOW)).state;
    const ended = endReviewSession(answered);
    expect(ended.current).toBeNull();
    expect(selfTestScore(ended, [rep()])).toEqual({
      right: 1,
      answered: 1,
      missed: [],
    });
    expect(endReviewSession(start()).current).toBeNull();
    expect(selfTestScore(endReviewSession(start()), [rep()]).answered).toBe(0);
  });
  it('leaves out of the list a missed move no repertoire holds any more', () => {
    const wrong = answerReview(start(), 'd4', clock(NOW)).state;
    expect(selfTestScore(wrong, []).missed).toEqual([]);
    expect(selfTestScore(wrong, []).answered).toBe(1);
  });
});
