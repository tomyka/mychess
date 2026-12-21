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
const empty: RepertoireGraph = { side: 'white', variations: [], moves: [] };
const [E4 = '', NF3 = '', BC4 = ''] = playerKeys(white);
const [C6 = '', D5 = ''] = playerKeys(black);
const WHITE_VARIATION = white.variations[0]?.id ?? '';
const BLACK_VARIATION = black.variations[0]?.id ?? '';

/** One variation a day, with `started` variations started today. */
const startedToday = (...started: [string, number][]) => ({
  allowance: allowanceOf({ variationsPerDay: 1, started }),
});

const repertoire = (
  g: RepertoireGraph,
  id: string,
  paused = false,
): TrainingRepertoire => ({ id, graph: g, paused });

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
    skippedLearnPass: new Set(),
    allowance: allowanceOf({ variationsPerDay: 1 }),
    openVariations: new Map(),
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

  it('asks only today’s share of the due moves, the budget left (R-300)', () => {
    const reviews = [dueNow(C6), dueNow(D5)];
    const rows = todayRows(day([B], reviews, { limits: { reviews: 1 } }), NOW);
    expect(rows.map((r) => [r.due, r.action])).toEqual([
      [2, { kind: 'review', count: 1 }],
    ]);
  });

  it('offers Learn instead of Review once the budget is spent (R-300)', () => {
    const rows = todayRows(
      day([B], [dueNow(C6)], { limits: { reviews: 0 } }),
      NOW,
    );
    expect(rows.map((r) => r.action?.kind)).not.toContain('review');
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
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'learn', variationId: WHITE_VARIATION }],
      ['b', null],
    ]);
  });

  it('cannot start a variation once today’s variations are started (R-269)', () => {
    const rows = todayRows(day([W], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => r.action)).toEqual([null]);
  });

  it('continues the variation in progress with no variation left today (R-270)', () => {
    const rows = todayRows(
      day([W], [fresh(E4)], {
        ...startedToday(['w', 1]),
        openVariations: new Map([['w', WHITE_VARIATION]]),
      }),
      NOW,
    );
    expect(rows.map((r) => r.action)).toEqual([
      { kind: 'learn', variationId: WHITE_VARIATION },
    ]);
  });

  it('can learn in a repertoire while another has used its variations (R-269)', () => {
    const rows = todayRows(day([W, B], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', null],
      ['b', { kind: 'learn', variationId: BLACK_VARIATION }],
    ]);
  });

  it('cannot learn in a repertoire set to 0, whatever the default (R-269)', () => {
    const rows = todayRows(
      day([W, B], [], {
        allowance: allowanceOf({
          variationsPerDay: 1,
          own: new Map([['b', 0]]),
        }),
      }),
      NOW,
    );
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'learn', variationId: WHITE_VARIATION }],
      ['b', null],
    ]);
  });

  it('starts a review before learning when moves are due', () => {
    // 'w' has a due move and new moves to learn; 'b' only new moves.
    const rows = todayRows(day([W, B], [dueNow(E4)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'review', count: 1 }],
      ['b', { kind: 'learn', variationId: BLACK_VARIATION }],
    ]);
  });

  it('starts nothing when every move is tracked and none is due', () => {
    const rows = todayRows(day([B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.due, r.action])).toEqual([[0, null]]);
  });

  it('reviews due moves even with the day’s variations used', () => {
    const rows = todayRows(
      day([W, B], [dueNow(E4)], startedToday(['w', 1], ['b', 1])),
      NOW,
    );
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'review', count: 1 }],
      ['b', null],
    ]);
  });

  it('gives a paused repertoire no due moves and nothing to learn', () => {
    const paused = repertoire(white, 'p', true);
    const rows = todayRows(day([paused], [dueNow(E4)]), NOW);
    expect(rows).toEqual([
      {
        repertoireId: 'p',
        due: 0,
        action: null,
        standing: {
          counts: { notStarted: 2, skipped: 0, due: 1, learned: 0 },
          mastered: false,
        },
        masteredShare: null,
      },
    ]);
  });

  it('counts each own move in its one state', () => {
    const rows = todayRows(
      day([W], [dueNow(E4), fresh(NF3), fresh(BC4)], {
        skippedLearnPass: new Set([BC4]),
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
        action: null,
        standing: {
          counts: { notStarted: 0, skipped: 0, due: 0, learned: 0 },
          mastered: false,
        },
        masteredShare: null,
      },
    ]);
  });

  it('gives each row its mastered share beside its standing (R-322)', () => {
    const rows = todayRows(day([W, B], [fresh(E4), dueNow(NF3)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.masteredShare])).toEqual([
      ['w', 33],
      ['b', null],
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
      skippedLearnPass: new Set([NF3]),
    });
    const tracked = trackedReviews(d);
    expect([...tracked.keys()]).toEqual([E4, NF3]);
    expect(tracked.get(E4)).toEqual({
      review: learned,
      skippedLearnPass: false,
    });
    expect(tracked.get(NF3)).toEqual({
      review: known,
      skippedLearnPass: true,
    });
  });
});

describe('a row’s action (R-243, R-246)', () => {
  it('is Learn 1 variation for a repertoire with new moves, none without (R-273)', () => {
    const rows = todayRows(day([W, B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.action])).toEqual([
      ['w', { kind: 'learn', variationId: WHITE_VARIATION }],
      ['b', null],
    ]);
  });

  it('is Review N for a repertoire with moves due', () => {
    const rows = todayRows(day([B], [dueNow(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => r.action)).toEqual([{ kind: 'review', count: 1 }]);
  });

  it('is none for a repertoire whose variations are used, moves left (R-246)', () => {
    const rows = todayRows(day([W], [], startedToday(['w', 1])), NOW);
    expect(rows.map((r) => r.action)).toEqual([null]);
  });
});

describe('todayAction (R-243, R-273, the hero)', () => {
  it('reviews the due moves first, whatever may be learned', () => {
    expect(todayAction(3, 'c1')).toEqual({ kind: 'review', count: 3 });
    expect(todayAction(1, null)).toEqual({ kind: 'review', count: 1 });
  });

  it('learns the variation when nothing is due', () => {
    expect(todayAction(0, 'c1')).toEqual({ kind: 'learn', variationId: 'c1' });
  });

  it('starts nothing when nothing is due or may be learned', () => {
    expect(todayAction(0, null)).toBeNull();
  });
});
