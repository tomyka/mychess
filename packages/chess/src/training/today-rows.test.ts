import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceOf } from './allowance';
import { DAY_MS, startReview, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import { todayAction, todayRows, trackedReviews } from './today-rows';
import type { TrainingDay } from './training-day';

const NOW = new Date('2026-11-25T08:00:00Z');

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Three White moves and two Black moves.
const white = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
const black = graph('1. e4 c6 2. d4 d5 *', 'black');
const empty: RepertoireGraph = { side: 'white', chapters: [], moves: [] };
const [E4 = '', NF3 = '', BC4 = ''] = playerKeys(white);
const [C6 = '', D5 = ''] = playerKeys(black);
const WHITE_CHAPTER = white.chapters[0]?.id ?? '';
const BLACK_CHAPTER = black.chapters[0]?.id ?? '';

/** One chapter a day, with `started` chapters started today. */
const startedToday = (...started: [string, number][]) => ({
  allowance: allowanceOf({ chaptersPerDay: 1, started }),
});

const repertoire = (
  g: RepertoireGraph,
  id: string,
  active = true,
): TrainingRepertoire => ({ id, graph: g, active });

/** A Review of `key` started at NOW: learned, due a day later. */
const fresh = (key: string): ReviewState => startReview(key, NOW);

/** A Review of `key` started a day before NOW: due now. */
const dueNow = (key: string): ReviewState =>
  startReview(key, new Date(NOW.getTime() - DAY_MS));

function day(
  repertoires: readonly TrainingRepertoire[],
  reviews: readonly ReviewState[] = [],
  overrides: Partial<TrainingDay> = {},
): TrainingDay {
  return {
    repertoires,
    reviews: new Map(reviews.map((r) => [r.key, r])),
    tracked: new Set(reviews.map((r) => r.key)),
    knownWithoutLearning: new Set(),
    allowance: allowanceOf({ chaptersPerDay: 1 }),
    openChapters: new Map(),
    limits: { reviews: 20 },
    ...overrides,
  };
}

const W = repertoire(white, 'w');
const B = repertoire(black, 'b');

describe('todayRows', () => {
  it('lists the repertoires with due moves first, then the learn order', () => {
    const rows = todayRows(day([W, B], [dueNow(C6)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.due])).toEqual([
      ['b', 1],
      ['w', 0],
    ]);
  });

  it('orders due repertoires by their earliest due Review', () => {
    const later = startReview(
      E4,
      new Date(NOW.getTime() - DAY_MS / 2 - DAY_MS),
    );
    const rows = todayRows(day([W, B], [dueNow(C6), dueNow(D5), later]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.due])).toEqual([
      ['w', 1],
      ['b', 2],
    ]);
  });

  it('keeps the learn order with nothing due', () => {
    const third = repertoire(white, 'x');
    const rows = todayRows(day([B, third, W]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.due])).toEqual([
      ['b', 0],
      ['x', 0],
      ['w', 0],
    ]);
  });

  it('can learn while moves are left and the allowance allows', () => {
    const rows = todayRows(day([W, B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.toLearn])).toEqual([
      ['w', 3],
      ['b', 0],
    ]);
  });

  it('cannot start a chapter once today’s chapters are started (R-269)', () => {
    const rows = todayRows(day([W], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => [r.toLearn, r.action])).toEqual([[0, null]]);
  });

  it('continues the chapter in progress with no chapter left today (R-270)', () => {
    const rows = todayRows(
      day([W], [fresh(E4)], {
        ...startedToday(['w', 1]),
        openChapters: new Map([['w', WHITE_CHAPTER]]),
      }),
      NOW,
    );
    expect(rows.map((r) => [r.toLearn, r.action])).toEqual([
      [2, { kind: 'learn', chapterId: WHITE_CHAPTER }],
    ]);
  });

  it('can learn in a repertoire while another has used its chapters (R-269)', () => {
    const rows = todayRows(day([W, B], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => [r.repertoireId, r.toLearn])).toEqual([
      ['w', 0],
      ['b', 2],
    ]);
  });

  it('cannot learn in a repertoire set to 0, whatever the default (R-269)', () => {
    const rows = todayRows(
      day([W, B], [], {
        allowance: allowanceOf({ chaptersPerDay: 1, own: new Map([['b', 0]]) }),
      }),
      NOW,
    );
    expect(rows.map((r) => [r.repertoireId, r.toLearn])).toEqual([
      ['w', 3],
      ['b', 0],
    ]);
  });

  it('starts a review before learning when moves are due', () => {
    // 'w' has a due move and new moves to learn; 'b' only new moves.
    const rows = todayRows(day([W, B], [dueNow(E4)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.toLearn, r.action])).toEqual([
      ['w', 2, { kind: 'review', count: 1 }],
      ['b', 2, { kind: 'learn', chapterId: BLACK_CHAPTER }],
    ]);
  });

  it('starts nothing when every move is tracked and none is due', () => {
    const rows = todayRows(day([B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.due, r.toLearn, r.action])).toEqual([
      [0, 0, null],
    ]);
  });

  it('reviews due moves even with the day’s chapters used', () => {
    const rows = todayRows(
      day([W, B], [dueNow(E4)], startedToday(['w', 1], ['b', 1])),
      NOW,
    );
    expect(rows.map((r) => [r.repertoireId, r.toLearn, r.action])).toEqual([
      ['w', 0, { kind: 'review', count: 1 }],
      ['b', 0, null],
    ]);
  });

  it('gives a paused repertoire no due moves and nothing to learn', () => {
    const paused = repertoire(white, 'p', false);
    const rows = todayRows(day([paused], [dueNow(E4)]), NOW);
    expect(rows).toEqual([
      {
        repertoireId: 'p',
        due: 0,
        toLearn: 0,
        action: null,
        standing: {
          counts: { notStarted: 2, skipped: 0, due: 1, learned: 0 },
          mastered: false,
        },
      },
    ]);
  });

  it('counts each own move in its one state', () => {
    const rows = todayRows(
      day([W], [dueNow(E4), fresh(NF3), fresh(BC4)], {
        knownWithoutLearning: new Set([BC4]),
      }),
      NOW,
    );
    expect(rows.map((r) => r.standing)).toEqual([
      {
        counts: { notStarted: 0, skipped: 1, due: 1, learned: 1 },
        mastered: false,
      },
    ]);
  });

  it('is mastered when every move is learned and recalled well', () => {
    const rows = todayRows(
      day([W, B], [fresh(E4), fresh(NF3), fresh(BC4), fresh(C6)]),
      NOW,
    );
    expect(rows.map((r) => [r.repertoireId, r.standing])).toEqual([
      [
        'w',
        {
          counts: { notStarted: 0, skipped: 0, due: 0, learned: 3 },
          mastered: true,
        },
      ],
      [
        'b',
        {
          counts: { notStarted: 1, skipped: 0, due: 0, learned: 1 },
          mastered: false,
        },
      ],
    ]);
  });

  it('gives a repertoire without own moves zero counts and nothing to learn', () => {
    const rows = todayRows(day([repertoire(empty, 'e')]), NOW);
    expect(rows).toEqual([
      {
        repertoireId: 'e',
        due: 0,
        toLearn: 0,
        action: null,
        standing: {
          counts: { notStarted: 0, skipped: 0, due: 0, learned: 0 },
          mastered: false,
        },
      },
    ]);
  });

  it('lists nothing without repertoires', () => {
    expect(todayRows(day([]), NOW)).toEqual([]);
  });
});

describe('trackedReviews', () => {
  it('pairs each Review with whether it entered by "I know this"', () => {
    const learned = fresh(E4);
    const known = fresh(NF3);
    const d = day([W], [learned, known], {
      knownWithoutLearning: new Set([NF3]),
    });
    const tracked = trackedReviews(d);
    expect([...tracked.keys()]).toEqual([E4, NF3]);
    expect(tracked.get(E4)).toEqual({
      review: learned,
      knownWithoutLearning: false,
    });
    expect(tracked.get(NF3)).toEqual({
      review: known,
      knownWithoutLearning: true,
    });
  });
});

describe('Learn N new (R-243)', () => {
  it('counts the new moves a learn session of the repertoire would teach', () => {
    const rows = todayRows(day([W, B]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.toLearn])).toEqual([
      ['w', 3],
      ['b', 2],
    ]);
  });

  it('counts only the moves not yet tracked', () => {
    const rows = todayRows(day([W], [fresh(E4)]), NOW);
    expect(rows.map((r) => r.toLearn)).toEqual([2]);
  });

  it('is 0 for a paused assignment (R-46)', () => {
    const rows = todayRows(day([repertoire(white, 'p', false)]), NOW);
    expect(rows.map((r) => [r.toLearn, r.action])).toEqual([[0, null]]);
  });

  it('is learn only when nothing is due', () => {
    const rows = todayRows(day([W], [dueNow(E4)]), NOW);
    expect(rows.map((r) => [r.due, r.toLearn, r.action])).toEqual([
      [1, 2, { kind: 'review', count: 1 }],
    ]);
  });
});

describe('a row’s action (R-243, R-246)', () => {
  it('is Learn 1 chapter for a repertoire with new moves, none without (R-273)', () => {
    const rows = todayRows(day([W, B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'learn', chapterId: WHITE_CHAPTER }],
      ['b', null],
    ]);
  });

  it('is Review N for a repertoire with moves due', () => {
    const rows = todayRows(day([B], [dueNow(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => r.action)).toEqual([{ kind: 'review', count: 1 }]);
  });

  it('is none for a repertoire whose chapters are used, moves left (R-246)', () => {
    const rows = todayRows(day([W], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => r.action)).toEqual([null]);
  });
});

describe('todayAction (R-243, R-273, the hero)', () => {
  it('reviews the due moves first, whatever may be learned', () => {
    expect(todayAction(3, 'c1')).toEqual({ kind: 'review', count: 3 });
    expect(todayAction(1, null)).toEqual({ kind: 'review', count: 1 });
  });

  it('learns the chapter when nothing is due', () => {
    expect(todayAction(0, 'c1')).toEqual({ kind: 'learn', chapterId: 'c1' });
  });

  it('starts nothing when nothing is due or may be learned', () => {
    expect(todayAction(0, null)).toBeNull();
  });
});
