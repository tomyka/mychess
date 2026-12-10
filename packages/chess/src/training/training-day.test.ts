import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceLeft, allowanceOf, startedTodayIn } from './allowance';
import {
  learnLines,
  learnStart,
  newKeys,
  nextLearn,
  repertoireLearning,
  toLearnCount,
  type LearnDay,
} from './learn-outlook';
import { VARIATION_REFUSALS, variationOwnKeys } from './variation-learning';

/** Where a session of `id` alone starts on `d`. */
const startIn = (d: LearnDay, id: string) => repertoireLearning(d, id).start;
/** The variation a session of `id` alone teaches on `d`. */
const variationIn = (d: LearnDay, id: string) =>
  repertoireLearning(d, id).variationId;
/** The repertoire a learn session of `d` teaches. */
const nextRepertoire = (d: LearnDay) => nextLearn(d)?.repertoireId ?? null;
import { learnPlan, type LearnLine } from './learn-plan';
import { buildQueue } from './queue';
import { DAY_MS, startReview, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import {
  dayStanding,
  dueByRepertoire,
  dueCount,
  dueReviews,
  nextDue,
  repertoireDay,
  startState,
  trainingCounts,
  trainingProgress,
  withLearned,
  type TrainingDay,
} from './training-day';

const NOW = new Date('2026-10-25T08:00:00Z');

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Four White moves.
const white = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *', 'white');
const black = graph('1. e4 c6 2. d4 d5 *', 'black');
// 1. c4 e6 2. d4 Nf6 reaches the position of 1. d4 Nf6 2. c4 e6, so the two
// repertoires share one key, 3. Nc3: five own moves held, not six.
const transposing = graph('1. d4 Nf6 2. c4 e6 3. Nc3 *', 'white');
const transposed = graph('1. c4 e6 2. d4 Nf6 3. Nc3 *', 'white');
const NC3 = playerKeys(transposing).at(-1) ?? '';
const [E4 = '', NF3 = '', BC4 = '', C3 = ''] = playerKeys(white);
const BLACK_KEYS = playerKeys(black);

const repertoire = (
  g: RepertoireGraph,
  id = 'r1',
  active = true,
): TrainingRepertoire => ({ id, graph: g, active });

/**
 * A day's parts to override, its Allowance given by its parts: the
 * player's default `variationsPerDay`, each repertoire's own number
 * (`variationsPerDayOf`) and the variations each started today
 * (`startedToday`).
 */
interface DayOverrides extends Partial<TrainingDay> {
  readonly variationsPerDay?: number;
  readonly variationsPerDayOf?: ReadonlyMap<string, number>;
  readonly startedToday?: ReadonlyMap<string, number>;
}

function day(overrides: DayOverrides = {}): TrainingDay {
  const {
    variationsPerDay = 1,
    variationsPerDayOf = new Map(),
    startedToday = new Map(),
    ...rest
  } = overrides;
  return {
    repertoires: [repertoire(white)],
    reviews: new Map(),
    tracked: new Set(),
    knownWithoutLearning: new Set(),
    allowance: allowanceOf({
      variationsPerDay,
      own: variationsPerDayOf,
      started: startedToday,
    }),
    openVariations: new Map(),
    limits: { reviews: 20 },
    ...rest,
  };
}

/** `count` variations started today in repertoire `id`. */
const started = (count: number, id = 'r1'): ReadonlyMap<string, number> =>
  new Map([[id, count]]);

const WHITE_VARIATION = white.variations[0]?.id ?? '';
const BLACK_VARIATION = black.variations[0]?.id ?? '';

/** A Review of `key` due `ms` after NOW (before it when negative). */
function reviewIn(key: string, ms: number): ReviewState {
  const review = startReview(key, NOW);
  return {
    ...review,
    fsrs: { ...review.fsrs, due: new Date(NOW.getTime() + ms) },
  };
}

/** The Reviews, by key, and the tracked keys they make. */
function reviewed(...reviews: ReviewState[]): Partial<TrainingDay> {
  return {
    reviews: new Map(reviews.map((r) => [r.key, r])),
    tracked: new Set(reviews.map((r) => r.key)),
  };
}

/**
 * A made-up position key: the side to move alternates, starting with White.
 * `prefix` keeps the keys of different made-up lines apart.
 */
const plyKey = (ply: number, prefix = 'p'): string =>
  `${prefix}${String(ply)} ${ply % 2 === 0 ? 'w' : 'b'} - -`;

/**
 * One variation of a White repertoire: a single line of `plies` half-moves
 * (240 by default, so 120 White moves). Counting reads only keys and the side
 * to move, so the positions are made up rather than played, which keeps the
 * test fast.
 */
function longLine(plies = 240, prefix = 'p'): RepertoireGraph {
  return {
    side: 'white',
    variations: [
      {
        id: 'c1',
        rootKey: plyKey(0, prefix),
        intro: null,
        nameSource: { kind: 'index', number: 1 },
      },
    ],
    moves: Array.from({ length: plies }, (_, ply) => ({
      from: plyKey(ply, prefix),
      to: plyKey(ply + 1, prefix),
      san: `m${String(ply)}`,
      uci: 'a1a2',
      arrows: [],
      circles: [],
      comment: null,
      nags: [],
      variations: ['c1'],
    })),
  };
}

// Two active repertoires, `a` then `b` in learn order, 15 own moves each and
// no key in common.
const GRAPH_A = longLine(30, 'a');
const GRAPH_B = longLine(30, 'b');
const twoRepertoires = [repertoire(GRAPH_A, 'a'), repertoire(GRAPH_B, 'b')];

/** A day training `twoRepertoires` with nothing learned yet. */
const twoDay = (overrides: DayOverrides = {}): TrainingDay =>
  day({ repertoires: twoRepertoires, ...overrides });

/** The new moves `lines` teach in repertoire `id`. */
const newIn = (lines: readonly LearnLine[], id: string): number =>
  newKeys(lines.filter((l) => l.repertoireId === id)).length;

describe('variations a day per repertoire (R-269)', () => {
  it('teaches a repertoire its whole next variation, with no daily cut', () => {
    expect(newIn(learnLines(twoDay()), 'a')).toBe(15);
    expect(toLearnCount(twoDay())).toBe(15);
  });

  it('starts a variation with the repertoire’s own number over the default', () => {
    const d = twoDay({
      variationsPerDayOf: new Map([['a', 2]]),
      startedToday: started(1, 'a'),
    });
    expect(newIn(learnLines(d), 'a')).toBe(15);
  });

  it('counts variations started today only against their repertoire', () => {
    const used = twoDay({ startedToday: started(1, 'a') });
    expect(startIn(used, 'a')).toEqual({ kind: 'limitReached' });
    expect(startIn(used, 'b')).toEqual({ kind: 'drill' });
  });

  it('teaches nothing with every repertoire at 0 variations or used', () => {
    expect(learnLines(twoDay({ variationsPerDay: 0 }))).toEqual([]);
    const over = twoDay({
      variationsPerDayOf: new Map([['b', 0]]),
      startedToday: started(1, 'a'),
    });
    expect(learnLines(over)).toEqual([]);
  });

  it('teaches one repertoire’s one variation, only one it may start or continue', () => {
    // A repertoire's variations started today, its own number, and whether
    // its variation is open.
    const counts = fc.record({
      started: fc.nat(2),
      own: fc.option(fc.nat(2)),
      open: fc.boolean(),
    });
    fc.assert(
      fc.property(counts, counts, fc.boolean(), (a, b, focused) => {
        const variationsPerDayOf = new Map<string, number>();
        if (a.own !== null) variationsPerDayOf.set('a', a.own);
        if (b.own !== null) variationsPerDayOf.set('b', b.own);
        const openVariations = new Map<string, string>();
        if (a.open) openVariations.set('a', 'c1');
        if (b.open) openVariations.set('b', 'c1');
        const d = twoDay({
          startedToday: new Map([
            ['a', a.started],
            ['b', b.started],
          ]),
          variationsPerDayOf,
          openVariations,
          ...(focused
            ? { focus: { repertoireId: 'b', variationId: 'c1' } }
            : {}),
        });
        const lines = learnLines(d);
        const ids = new Set(lines.map((l) => l.repertoireId));
        expect(ids.size).toBeLessThan(2);
        for (const id of ids)
          expect(
            openVariations.has(id) || allowanceLeft(d.allowance, id) > 0,
          ).toBe(true);
        expect(newKeys(lines)).toHaveLength(lines.length === 0 ? 0 : 15);
      }),
    );
  });
});

describe('an unscoped learn session (R-239, R-273)', () => {
  it('teaches the first repertoire that may learn a variation, only it', () => {
    const d = twoDay({ startedToday: started(1, 'a') });
    expect(nextRepertoire(d)).toBe('b');
    const lines = learnLines(d);
    expect(lines.map((l) => l.repertoireId)).toEqual(['b']);
    expect(newKeys(lines)).toHaveLength(15);
    expect(toLearnCount(d)).toBe(15);
    expect(learnStart(d)).toEqual({ kind: 'drill' });
  });

  it('starts with the first repertoire in learn order when both may start', () => {
    expect(nextRepertoire(twoDay())).toBe('a');
    expect(learnLines(twoDay()).map((l) => l.repertoireId)).toEqual(['a']);
    expect(variationIn(twoDay(), 'a')).toBe('c1');
  });

  it('continues the first repertoire’s open variation with no variation left today', () => {
    const [first = ''] = playerKeys(GRAPH_A);
    const d = twoDay({
      startedToday: started(1, 'a'),
      openVariations: new Map([['a', 'c1']]),
      tracked: new Set([first]),
    });
    expect(nextRepertoire(d)).toBe('a');
    expect(newIn(learnLines(d), 'a')).toBe(14);
    expect(newIn(learnLines(d), 'b')).toBe(0);
  });

  it('says the limit is reached when every repertoire with moves used its variations', () => {
    const d = twoDay({
      startedToday: new Map([
        ['a', 1],
        ['b', 1],
      ]),
    });
    expect(nextRepertoire(d)).toBeNull();
    expect(learnLines(d)).toEqual([]);
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
    expect(toLearnCount(d)).toBe(0);
  });

  it('skips a repertoire with every move learned, and a paused one', () => {
    const learnedA = twoDay({ tracked: new Set(playerKeys(GRAPH_A)) });
    expect(nextRepertoire(learnedA)).toBe('b');
    const pausedA = twoDay({
      repertoires: [repertoire(GRAPH_A, 'a', false), repertoire(GRAPH_B, 'b')],
    });
    expect(nextRepertoire(pausedA)).toBe('b');
  });

  it('has no next repertoire when every move is learned', () => {
    const d = twoDay({
      tracked: new Set([...playerKeys(GRAPH_A), ...playerKeys(GRAPH_B)]),
    });
    expect(nextRepertoire(d)).toBeNull();
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
  });

  it('keeps a focus on its repertoire, whatever the order', () => {
    const d = twoDay({ focus: { repertoireId: 'b', variationId: 'c1' } });
    expect(learnLines(d).map((l) => l.repertoireId)).toEqual(['b']);
    expect(newIn(learnLines(d), 'b')).toBe(15);
  });

  it('is limit reached for a focus whose repertoire used its variations', () => {
    const d = twoDay({
      focus: { repertoireId: 'b', variationId: 'c1' },
      startedToday: started(1, 'b'),
    });
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
  });
});

describe('a key two repertoires share (R-53, R-270)', () => {
  // `a` then `b` in learn order; both hold 3. Nc3 by transposition.
  const second = repertoire(transposed, 'b');
  const shared = [repertoire(transposing, 'a'), second];
  const sharedDay = (overrides: DayOverrides = {}): TrainingDay =>
    day({ repertoires: shared, ...overrides });
  const variationOf = (g: RepertoireGraph): string => g.variations[0]?.id ?? '';
  const START = new Date('2026-10-24T21:00:00Z');

  it('is taught under the first repertoire, then known in the second', () => {
    expect(nextRepertoire(sharedDay())).toBe('a');
    expect(newKeys(learnLines(sharedDay()))).toContain(NC3);
    const plan = learnPlan(second, new Set([NC3]), variationOf(transposed));
    expect(newKeys(plan)).not.toContain(NC3);
    expect(newKeys(plan)).toHaveLength(2);
  });

  it('is taught under the second repertoire when the first may not start', () => {
    const d = sharedDay({ variationsPerDayOf: new Map([['a', 0]]) });
    expect(nextRepertoire(d)).toBe('b');
    expect(newKeys(learnLines(d))).toContain(NC3);
  });

  it('opens and counts against the repertoire that taught it only', () => {
    // Learned in `b`'s learn pass, as when `a` could not start.
    const next = withLearned(
      sharedDay(),
      [
        {
          key: NC3,
          repertoireId: 'b',
          variationId: variationOf(transposed),
          at: NOW,
        },
      ],
      START,
    );
    expect(startedTodayIn(next.allowance, 'b')).toBe(1);
    expect(startedTodayIn(next.allowance, 'a')).toBe(0);
    expect(next.openVariations).toEqual(
      new Map([['b', variationOf(transposed)]]),
    );
    // `a` holds the move too, by transposition: nothing of it opened (R-270).
    expect(variationIn(next, 'a')).toBe(variationOf(transposing));
    expect(startIn(next, 'a')).toEqual({ kind: 'drill' });
    expect(newKeys(learnLines(next))).not.toContain(NC3);
  });
});

describe('withLearned opens variations (R-269, R-270)', () => {
  const START = new Date('2026-10-24T21:00:00Z');
  // Two variations sharing only 1. e4 (a position has one own answer).
  const twoVariations = graph(
    '1. e4 e5 2. Nf3 Nc6 3. Bc4 *\n\n1. e4 c5 2. Nf3 d6 3. d4 *',
    'white',
  );
  const [ONE = '', TWO = ''] = twoVariations.variations.map((c) => c.id);
  const [e4 = '', nf3 = '', bc4 = ''] = variationOwnKeys(twoVariations, ONE);
  const d4 = variationOwnKeys(twoVariations, TWO).at(-1) ?? '';
  const variationDay = (overrides: DayOverrides = {}): TrainingDay =>
    day({ repertoires: [repertoire(twoVariations)], ...overrides });
  const move = (key: string, variationId: string | undefined, at = NOW) => ({
    key,
    repertoireId: 'r1',
    variationId,
    at,
  });

  it('opens a variation on its first learned move and uses one start', () => {
    const next = withLearned(variationDay(), [move(e4, ONE)], START);
    expect(next.openVariations).toEqual(new Map([['r1', ONE]]));
    expect(startedTodayIn(next.allowance, 'r1')).toBe(1);
    expect(learnStart(next)).toEqual({ kind: 'drill' });
    expect(variationIn(next, 'r1')).toBe(ONE);
  });

  it('uses no start for a second move of the open variation', () => {
    const next = withLearned(
      variationDay(),
      [move(e4, ONE), move(nf3, ONE)],
      START,
    );
    expect(startedTodayIn(next.allowance, 'r1')).toBe(1);
    const later = withLearned(next, [move(bc4, ONE)], START);
    expect(startedTodayIn(later.allowance, 'r1')).toBe(1);
  });

  it('opens nothing for a move that names no variation', () => {
    const next = withLearned(variationDay(), [move(e4, undefined)], START);
    expect(next.openVariations).toEqual(new Map());
    expect(startedTodayIn(next.allowance, 'r1')).toBe(0);
    expect(next.tracked.has(e4)).toBe(true);
  });

  it('opens nothing for a variation that does not hold the move, or a repertoire the day does not hold', () => {
    const wrong = withLearned(variationDay(), [move(bc4, TWO)], START);
    expect(wrong.openVariations).toEqual(new Map());
    const elsewhere = withLearned(
      variationDay(),
      [{ ...move(e4, ONE), repertoireId: 'gone' }],
      START,
    );
    expect(elsewhere.openVariations).toEqual(new Map());
    expect(elsewhere.allowance.startedToday).toEqual(new Map());
  });

  it('opens nothing while another variation is in progress', () => {
    const open = variationDay({ openVariations: new Map([['r1', ONE]]) });
    const next = withLearned(open, [move(d4, TWO)], START);
    expect(next.openVariations).toEqual(new Map([['r1', ONE]]));
    expect(startedTodayIn(next.allowance, 'r1')).toBe(0);
  });

  it('opens the next variation once the open one is complete, with a start', () => {
    const next = withLearned(
      variationDay({ variationsPerDay: 2 }),
      [move(e4, ONE), move(nf3, ONE), move(bc4, ONE), move(d4, TWO)],
      START,
    );
    expect(next.openVariations).toEqual(new Map([['r1', TWO]]));
    expect(startedTodayIn(next.allowance, 'r1')).toBe(2);
  });

  it('closes the open variation once its last move is learned (R-270)', () => {
    const next = withLearned(
      variationDay(),
      [move(e4, ONE), move(nf3, ONE), move(bc4, ONE)],
      START,
    );
    expect(next.openVariations).toEqual(new Map());
    expect(startedTodayIn(next.allowance, 'r1')).toBe(1);
  });

  it("closes another repertoire's open variation a learn pass completes (R-271)", () => {
    const italianOnly = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
    const both = variationDay({
      repertoires: [repertoire(twoVariations), repertoire(italianOnly, 'r2')],
      openVariations: new Map([['r1', ONE]]),
      tracked: new Set([e4, nf3]),
    });
    const [r2Variation] = italianOnly.variations.map((c) => c.id);
    const next = withLearned(
      both,
      [{ ...move(bc4, r2Variation), repertoireId: 'r2' }],
      START,
    );
    expect(next.openVariations).toEqual(new Map());
    expect(variationIn(next, 'r1')).toBe(TWO);
  });

  it('never leaves a complete variation open, whatever is learned in whatever order', () => {
    const keys = [
      ...new Set([e4, nf3, bc4, ...variationOwnKeys(twoVariations, TWO)]),
    ];
    const variationOfKey = (key: string) =>
      variationOwnKeys(twoVariations, ONE).includes(key) ? ONE : TWO;
    fc.assert(
      fc.property(fc.shuffledSubarray(keys), fc.boolean(), (learned, split) => {
        const moves = learned.map((key) => move(key, variationOfKey(key)));
        const half = split ? Math.floor(moves.length / 2) : moves.length;
        const next = withLearned(
          withLearned(variationDay(), moves.slice(0, half), START),
          moves.slice(half),
          START,
        );
        const open = next.openVariations.get('r1');
        const untracked = (id: string) =>
          variationOwnKeys(twoVariations, id).some((k) => !next.tracked.has(k));
        expect(open === undefined || untracked(open)).toBe(true);
      }),
    );
  });

  it('opens a variation learned before today without using today’s start', () => {
    const yesterday = new Date(START.getTime() - 1);
    const next = withLearned(variationDay(), [move(e4, ONE, yesterday)], START);
    expect(next.openVariations).toEqual(new Map([['r1', ONE]]));
    expect(startedTodayIn(next.allowance, 'r1')).toBe(0);
    const atStart = withLearned(variationDay(), [move(e4, ONE, START)], START);
    expect(startedTodayIn(atStart.allowance, 'r1')).toBe(1);
  });

  it('counts each repertoire’s starts against it', () => {
    const [a1 = '', a2 = ''] = playerKeys(GRAPH_A);
    const [b1 = ''] = playerKeys(GRAPH_B);
    const next = withLearned(
      twoDay(),
      [
        { key: a1, repertoireId: 'a', variationId: 'c1', at: NOW },
        { key: b1, repertoireId: 'b', variationId: 'c1', at: NOW },
        { key: a2, repertoireId: 'a', variationId: 'c1', at: NOW },
      ],
      START,
    );
    expect(next.allowance.startedToday).toEqual(
      new Map([
        ['a', 1],
        ['b', 1],
      ]),
    );
    expect(allowanceLeft(next.allowance, 'a')).toBe(0);
  });
});

describe('dueCount', () => {
  it('counts the Reviews due at now, not those due later nor new moves', () => {
    const d = day(reviewed(reviewIn(E4, -DAY_MS), reviewIn(NF3, 1)));
    expect(dueCount(d, NOW)).toBe(1);
  });

  it('counts a Review due exactly now', () => {
    const d = day(reviewed(reviewIn(E4, 0)));
    expect(dueCount(d, NOW)).toBe(1);
    expect(dueCount(d, new Date(NOW.getTime() - 1))).toBe(0);
  });

  it('counts a key held by two repertoires once', () => {
    const d = day({
      repertoires: [repertoire(white, 'a'), repertoire(white, 'b')],
      ...reviewed(reviewIn(E4, -1)),
    });
    expect(dueCount(d, NOW)).toBe(1);
  });

  it('ignores paused repertoires and Reviews no active repertoire holds', () => {
    const d = day({
      repertoires: [
        repertoire(white, 'r1', false),
        repertoire(transposing, 'r2'),
      ],
      ...reviewed(reviewIn(E4, -1), reviewIn(BLACK_KEYS[0] ?? '', -1)),
    });
    expect(dueCount(d, NOW)).toBe(0);
  });

  it('is not capped at the largest session size', () => {
    const big = longLine();
    const keys = new Set(playerKeys(big));
    expect(keys.size).toBeGreaterThan(100);
    const d = day({
      repertoires: [repertoire(big)],
      limits: { reviews: 100 },
      ...reviewed(...[...keys].map((k) => reviewIn(k, -1))),
    });
    expect(dueCount(d, NOW)).toBe(keys.size);
  });

  it("equals buildQueue's review count when they fit in a session", () => {
    const graphs = [white, black, transposing];
    const allKeys = [...new Set(graphs.flatMap(playerKeys))];
    expect(() => {
      fc.assert(
        fc.property(
          fc.array(fc.boolean(), { minLength: 3, maxLength: 3 }),
          fc.array(fc.option(fc.integer({ min: -3, max: 3 })), {
            minLength: allKeys.length,
            maxLength: allKeys.length,
          }),
          (active, offsets) => {
            const repertoires = graphs.map((g, i) =>
              repertoire(g, `r${String(i)}`, active[i] ?? false),
            );
            const reviews = new Map<string, ReviewState>();
            allKeys.forEach((k, i) => {
              const days = offsets[i];
              if (days !== null && days !== undefined)
                reviews.set(k, reviewIn(k, days * DAY_MS));
            });
            const q = buildQueue({ repertoires, reviews }, NOW, {
              reviews: 100,
            });
            return (
              q.ok &&
              dueCount({ repertoires, reviews }, NOW) === q.value.reviews.length
            );
          },
        ),
      );
    }).not.toThrow();
  });
});

describe('dueReviews', () => {
  it('holds the due Reviews, the earliest due first, up to the session size', () => {
    const keys = [...playerKeys(white), ...playerKeys(transposing)];
    const d = day({
      repertoires: [repertoire(white, 'w'), repertoire(transposing, 't')],
      limits: { reviews: 10 },
      ...reviewed(...keys.map((k, i) => reviewIn(k, -(i + 1) * 1000))),
    });
    const due = dueReviews(d, NOW);
    expect(due).toHaveLength(7);
    expect(due[0]?.key).toBe(keys.at(-1));
    expect(due.at(-1)?.key).toBe(E4);
  });

  it('cuts at the session size', () => {
    const big = graph(
      '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 *',
      'white',
    );
    const keys = playerKeys(big);
    expect(keys.length).toBeGreaterThan(10);
    const d = day({
      repertoires: [repertoire(big)],
      limits: { reviews: 10 },
      ...reviewed(...keys.map((k) => reviewIn(k, -1))),
    });
    expect(dueReviews(d, NOW)).toHaveLength(10);
  });

  it('reads the Reviews it is given, such as a drill graded copy', () => {
    const d = day(reviewed(reviewIn(E4, -1)));
    expect(dueReviews(d, NOW).map((i) => i.key)).toEqual([E4]);
    const graded = { ...d, reviews: new Map([[E4, reviewIn(E4, DAY_MS)]]) };
    expect(dueReviews(graded, NOW)).toEqual([]);
  });

  it('throws on limits out of range: the settings were parsed already', () => {
    expect(() => dueReviews(day({ limits: { reviews: 101 } }), NOW)).toThrow(
      'training limits: reviews',
    );
  });
});

describe('nextDue', () => {
  it('is the earliest Review due after now', () => {
    const d = day(reviewed(reviewIn(E4, 3 * DAY_MS), reviewIn(NF3, DAY_MS)));
    expect(nextDue(d, NOW)).toEqual(new Date(NOW.getTime() + DAY_MS));
  });

  it('skips the Reviews due now', () => {
    const d = day(
      reviewed(reviewIn(E4, 0), reviewIn(NF3, -1), reviewIn(BC4, 5)),
    );
    expect(nextDue(d, NOW)).toEqual(new Date(NOW.getTime() + 5));
  });

  it('is null without a Review due later', () => {
    expect(nextDue(day(), NOW)).toBeNull();
    expect(nextDue(day(reviewed(reviewIn(E4, -1))), NOW)).toBeNull();
  });

  it('leaves out paused repertoires and Reviews no repertoire holds', () => {
    const d = day({
      repertoires: [repertoire(white), repertoire(black, 'b', false)],
      ...reviewed(reviewIn(BLACK_KEYS[0] ?? '', 1), reviewIn('x b - - e5', 2)),
    });
    expect(nextDue(d, NOW)).toBeNull();
  });
});

describe('trainingProgress', () => {
  it('splits the held own moves into learned, due and to learn', () => {
    const d = day(
      reviewed(reviewIn(E4, -1), reviewIn(NF3, 0), reviewIn(BC4, DAY_MS)),
    );
    expect(trainingProgress(d, NOW)).toEqual({
      reviewed: 3,
      due: 2,
      toLearn: 1,
      nextDue: new Date(NOW.getTime() + DAY_MS),
    });
  });

  it('counts a transposed move once and leaves paused repertoires out', () => {
    expect(playerKeys(transposed)).toContain(NC3);
    const d = day({
      repertoires: [
        repertoire(transposing, 'a'),
        repertoire(transposed, 'b'),
        repertoire(white, 'w', false),
      ],
      ...reviewed(reviewIn(NC3, -1), reviewIn(E4, -1)),
    });
    expect(trainingProgress(d, NOW)).toEqual({
      reviewed: 1,
      due: 1,
      toLearn: 4,
      nextDue: null,
    });
  });
});

describe('learnLines and newKeys', () => {
  it('plans every untracked move of the variation, never a learned one', () => {
    const d = day({
      ...reviewed(reviewIn(E4, DAY_MS)),
      limits: { reviews: 20 },
      startedToday: started(1),
      openVariations: new Map([['r1', WHITE_VARIATION]]),
    });
    expect(newKeys(learnLines(d))).toEqual([NF3, BC4, C3]);
  });

  it('plans only the active repertoires', () => {
    const d = day({
      repertoires: [repertoire(white, 'w', false), repertoire(black, 'b')],
    });
    expect(newKeys(learnLines(d))).toEqual(BLACK_KEYS);
  });
});

describe('a focused training day (R-272)', () => {
  const variationId = WHITE_VARIATION;
  const focus = { repertoireId: 'r1', variationId };
  const other = graph('1. d4 d5 2. c4 *', 'white');

  it('teaches only the focus variation, whole', () => {
    const focused = day({
      repertoires: [repertoire(other, 'r0'), repertoire(white)],
      focus,
      limits: { reviews: 20 },
    });
    expect(learnLines(focused).map((l) => l.repertoireId)).toEqual(['r1']);
    expect(newKeys(learnLines(focused))).toEqual([E4, NF3, BC4, C3]);
    expect(toLearnCount(focused)).toBe(4);
  });
  it('has nothing left when the focus is learned, whatever else is not', () => {
    const focused = day({
      repertoires: [repertoire(other, 'r0'), repertoire(white)],
      tracked: new Set([E4, NF3, BC4, C3]),
      focus,
    });
    expect(learnStart(focused)).toEqual({ kind: 'nothingLeft' });
    expect(startState(focused, 'learn', NOW)).toEqual({ kind: 'nothingLeft' });
  });
  it('is limit reached when the focus has moves left but no variation may start', () => {
    const focused = day({
      repertoires: [repertoire(other, 'r0'), repertoire(white)],
      tracked: new Set([E4]),
      focus,
      startedToday: started(1),
    });
    expect(learnStart(focused)).toEqual({ kind: 'limitReached' });
    expect(
      learnStart({
        ...focused,
        allowance: allowanceOf({ variationsPerDay: 2, started: started(1) }),
      }),
    ).toEqual({
      kind: 'drill',
    });
  });

  it('waits on the variation in progress for a focus on another (R-270)', () => {
    const twoVariations = graph(
      '1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nc3 *',
      'white',
    );
    const [one = '', two = ''] = twoVariations.variations.map((c) => c.id);
    const focused = day({
      repertoires: [repertoire(twoVariations)],
      openVariations: new Map([['r1', one]]),
      focus: { repertoireId: 'r1', variationId: two },
    });
    const waits = {
      kind: 'variationInProgress',
      refusal: { reason: VARIATION_REFUSALS.inProgress, variationId: one },
    };
    expect(learnStart(focused)).toEqual(waits);
    expect(startState(focused, 'learn', NOW)).toEqual(waits);
  });
});

describe('withLearned (decision 2)', () => {
  /** Midnight in Vilnius on 25 October 2026 (UTC+3 until 04:00 local). */
  const DAY_START = new Date('2026-10-24T21:00:00Z');

  /** A move of `white`'s one variation learned in repertoire r1 at `at`. */
  const learnedMove = (key: string, at = NOW) => ({
    key,
    repertoireId: 'r1',
    variationId: WHITE_VARIATION,
    at,
  });

  it('a move learned in the browser is tracked, so no learn plan teaches it again', () => {
    expect(newKeys(learnLines(day()))).toContain(E4);
    const caught = withLearned(day(), [learnedMove(E4)], DAY_START);
    expect(caught.tracked.has(E4)).toBe(true);
    expect(caught.reviews.get(E4)).toEqual(startReview(E4, NOW));
    expect(newKeys(learnLines(caught))).not.toContain(E4);
    expect(newKeys(learnLines(caught))).toEqual([NF3, BC4, C3]);
  });
  it('uses today’s variation only when learned today', () => {
    const startedBy = (at: Date) =>
      withLearned(
        day(),
        [learnedMove(E4, at)],
        DAY_START,
      ).allowance.startedToday.get('r1');
    expect(startedBy(NOW)).toBe(1);
    expect(startedBy(DAY_START)).toBe(1);
    expect(startedBy(new Date(DAY_START.getTime() + DAY_MS))).toBe(1);
    expect(startedBy(new Date(DAY_START.getTime() - 1))).toBeUndefined();
  });
  it('leaves a move the snapshot already tracks, and takes a key once', () => {
    const known = day({
      reviews: new Map([[E4, startReview(E4, NOW)]]),
      tracked: new Set([E4]),
      startedToday: started(1),
    });
    expect(withLearned(known, [learnedMove(E4)], DAY_START)).toBe(known);
    const twice = withLearned(
      day(),
      [learnedMove(NF3), learnedMove(NF3, new Date(NOW.getTime() + 1000))],
      DAY_START,
    );
    expect(startedTodayIn(twice.allowance, 'r1')).toBe(1);
    expect(twice.reviews.get(NF3)).toEqual(startReview(NF3, NOW));
  });
  it('keeps the snapshot’s Reviews and tracked keys, and does not change it', () => {
    const base = day(reviewed(reviewIn(E4, DAY_MS)));
    const caught = withLearned(base, [learnedMove(NF3)], DAY_START);
    expect([...caught.tracked]).toEqual([E4, NF3]);
    expect(caught.reviews.get(E4)).toEqual(reviewIn(E4, DAY_MS));
    expect(base.tracked.has(NF3)).toBe(false);
    expect(base.reviews.has(NF3)).toBe(false);
    expect(caught.limits).toBe(base.limits);
  });
  it('keeps the keys known without learning: a learned move is not one', () => {
    const base = day({
      ...reviewed(reviewIn(E4, DAY_MS)),
      knownWithoutLearning: new Set([E4]),
    });
    const caught = withLearned(base, [learnedMove(NF3)], DAY_START);
    expect(caught).not.toBe(base);
    expect([...caught.knownWithoutLearning]).toEqual([E4]);
  });
});

describe('repertoireDay', () => {
  const W = repertoire(white, 'w');
  const B = repertoire(black, 'b');
  const base = day({
    repertoires: [W, B],
    ...reviewed(reviewIn(E4, DAY_MS), reviewIn(BLACK_KEYS[0] ?? '', DAY_MS)),
    knownWithoutLearning: new Set([E4]),
    startedToday: started(1),
    openVariations: new Map([['b', BLACK_VARIATION]]),
    limits: { reviews: 5 },
    variationsPerDay: 2,
  });

  it('keeps only that repertoire, and the day’s Reviews, keys, open variations and limits', () => {
    const narrowed = repertoireDay(base, 'b');
    expect(narrowed.repertoires).toEqual([B]);
    expect(narrowed.reviews).toBe(base.reviews);
    expect(narrowed.tracked).toBe(base.tracked);
    expect(narrowed.knownWithoutLearning).toBe(base.knownWithoutLearning);
    expect(narrowed.allowance).toBe(base.allowance);
    expect(narrowed.openVariations).toBe(base.openVariations);
    expect(narrowed.limits).toBe(base.limits);
    expect(base.repertoires).toEqual([W, B]);
  });
  it('keeps a focus on that repertoire and drops one on another', () => {
    const focus = { repertoireId: 'w', variationId: 'c1' };
    expect(repertoireDay({ ...base, focus }, 'w').focus).toEqual(focus);
    expect('focus' in repertoireDay({ ...base, focus }, 'b')).toBe(false);
    expect('focus' in repertoireDay(base, 'w')).toBe(false);
  });
  it('narrows part of a day, keeping only what it holds', () => {
    const held = { repertoires: [W, B], reviews: base.reviews };
    expect(repertoireDay(held, 'w')).toEqual({
      repertoires: [W],
      reviews: base.reviews,
    });
  });
  it('holds no repertoire for an id the day does not hold', () => {
    const narrowed = repertoireDay(base, 'nope');
    expect(narrowed.repertoires).toEqual([]);
    expect(dueCount(narrowed, NOW)).toBe(0);
  });
});

describe('repertoireLearning: where a session of one repertoire starts', () => {
  const d = (overrides: DayOverrides = {}): TrainingDay =>
    day({
      repertoires: [repertoire(white, 'w'), repertoire(black, 'b')],
      ...overrides,
    });

  it('drills while the repertoire has moves left and a variation may start', () => {
    expect(startIn(d(), 'b')).toEqual({ kind: 'drill' });
  });
  it('is limit reached with moves left but the day’s variations used', () => {
    expect(startIn(d({ startedToday: started(1, 'b') }), 'b')).toEqual({
      kind: 'limitReached',
    });
  });
  it('has nothing left once its own moves are tracked, whatever the others hold', () => {
    const tracked = d({ tracked: new Set(BLACK_KEYS) });
    expect(startIn(tracked, 'b')).toEqual({ kind: 'nothingLeft' });
    expect(startIn(tracked, 'w')).toEqual({ kind: 'drill' });
  });
  it('has nothing left for a paused repertoire', () => {
    const paused = day({ repertoires: [repertoire(white, 'w', false)] });
    expect(startIn(paused, 'w')).toEqual({ kind: 'nothingLeft' });
  });
  it('has nothing left for an id the day does not hold', () => {
    expect(startIn(d(), 'nope')).toEqual({ kind: 'nothingLeft' });
  });
  it('learns only the focus when it names that repertoire', () => {
    // A focus on a variation 'w' does not hold leaves nothing to learn in 'w';
    // 'b' drops the focus, so its own moves are still to learn.
    const focused = d({ focus: { repertoireId: 'w', variationId: 'none' } });
    expect(startIn(focused, 'w')).toEqual({ kind: 'nothingLeft' });
    expect(startIn(focused, 'b')).toEqual({ kind: 'drill' });
  });
});

describe('dueByRepertoire (R-207)', () => {
  /** A Review learned `days` before NOW: due since a day after that. */
  const learnedAgo = (key: string, days: number): ReviewState =>
    startReview(key, new Date(NOW.getTime() - days * DAY_MS));
  const [C6 = '', D5 = ''] = BLACK_KEYS;

  it('lists each repertoire with due moves, its own count, the most urgent first', () => {
    const d = day({
      repertoires: [repertoire(white, 'w'), repertoire(black, 'b')],
      reviews: new Map([
        [E4, learnedAgo(E4, 2)],
        [C6, learnedAgo(C6, 3)],
        [D5, learnedAgo(D5, 2)],
      ]),
    });
    expect(dueByRepertoire(d, NOW)).toEqual([
      { repertoireId: 'b', due: 2 },
      { repertoireId: 'w', due: 1 },
    ]);
  });
  it('keeps learn order between repertoires due since the same time', () => {
    const d = day({
      repertoires: [repertoire(white, 'w'), repertoire(black, 'b')],
      reviews: new Map([
        [E4, learnedAgo(E4, 2)],
        [C6, learnedAgo(C6, 2)],
      ]),
    });
    expect(dueByRepertoire(d, NOW)).toEqual([
      { repertoireId: 'w', due: 1 },
      { repertoireId: 'b', due: 1 },
    ]);
  });
  it('counts a shared move in each repertoire that holds it, as each one’s review asks it', () => {
    const d = day({
      repertoires: [repertoire(transposing, 'a'), repertoire(transposed, 'b')],
      reviews: new Map([[NC3, learnedAgo(NC3, 2)]]),
    });
    expect(dueByRepertoire(d, NOW)).toEqual([
      { repertoireId: 'a', due: 1 },
      { repertoireId: 'b', due: 1 },
    ]);
  });
  it('counts a Review due exactly now, not one due a moment later', () => {
    const d = day(reviewed(reviewIn(E4, 0), reviewIn(NF3, 1)));
    expect(dueByRepertoire(d, NOW)).toEqual([{ repertoireId: 'r1', due: 1 }]);
  });
  it('leaves out paused repertoires and those with nothing due', () => {
    const d = day({
      repertoires: [repertoire(white, 'w', false), repertoire(black, 'b')],
      reviews: new Map([
        [E4, learnedAgo(E4, 2)],
        [C6, learnedAgo(C6, 0)],
      ]),
    });
    expect(dueByRepertoire(d, NOW)).toEqual([]);
  });
  it('sums to the moves due across repertoires that share none', () => {
    const d = day({
      repertoires: [repertoire(white, 'w'), repertoire(black, 'b')],
      reviews: new Map(
        [E4, NF3, C6].map((k) => [k, learnedAgo(k, 2)] as const),
      ),
    });
    const total = dueByRepertoire(d, NOW).reduce((n, r) => n + r.due, 0);
    expect(total).toBe(dueCount(d, NOW));
  });
});

describe('trainingCounts', () => {
  it('is every due Review, not cut at a session', () => {
    const d = day({
      ...reviewed(reviewIn(E4, -1), reviewIn(NF3, -1)),
      limits: { reviews: 1 },
    });
    expect(trainingCounts(d, NOW)).toEqual({ due: 2 });
    expect(trainingCounts(day(), NOW)).toEqual({ due: 0 });
  });
});

describe('startState', () => {
  it('is no moves when no repertoire holds a move of the player side', () => {
    const empty = graph('1. e4 *', 'black');
    expect(
      startState(day({ repertoires: [repertoire(empty)] }), 'review', NOW),
    ).toEqual({
      kind: 'noMoves',
    });
    expect(startState(day({ repertoires: [] }), 'learn', NOW)).toEqual({
      kind: 'noMoves',
    });
  });

  it('counts a paused repertoire as holding moves', () => {
    const d = day({ repertoires: [repertoire(white, 'r1', false)] });
    expect(startState(d, 'review', NOW)).toEqual({
      kind: 'nothingDue',
      toLearn: 0,
    });
    expect(startState(d, 'learn', NOW)).toEqual({ kind: 'nothingLeft' });
  });

  it('reviews when a Review is due', () => {
    expect(startState(day(reviewed(reviewIn(E4, 0))), 'review', NOW)).toEqual({
      kind: 'drill',
    });
  });

  it('is nothing due, with the new moves the variation in progress has left', () => {
    const d = day({
      ...reviewed(reviewIn(E4, DAY_MS)),
      limits: { reviews: 20 },
      startedToday: started(1),
      openVariations: new Map([['r1', WHITE_VARIATION]]),
    });
    expect(startState(d, 'review', NOW)).toEqual({
      kind: 'nothingDue',
      toLearn: 3,
    });
  });

  it('learns while new moves are left and a variation may start', () => {
    expect(startState(day(), 'learn', NOW)).toEqual({ kind: 'drill' });
  });

  it('is limit reached when moves are left but the day’s variations are used', () => {
    expect(startState(day({ startedToday: started(1) }), 'learn', NOW)).toEqual(
      {
        kind: 'limitReached',
      },
    );
  });

  it('is nothing left when every active own move is learned', () => {
    const d = day(
      reviewed(...[E4, NF3, BC4, C3].map((k) => reviewIn(k, DAY_MS))),
    );
    expect(startState(d, 'learn', NOW)).toEqual({ kind: 'nothingLeft' });
  });

  it('is nothing due with nothing to learn once today’s variations are used', () => {
    expect(
      startState(day({ startedToday: started(1) }), 'review', NOW),
    ).toEqual({
      kind: 'nothingDue',
      toLearn: 0,
    });
  });
});

/**
 * `white` plus an own move no variation reaches: it has no variation, so no
 * variation walk leads to it. Training never offers it, so it is not held.
 */
const withOrphan: RepertoireGraph = {
  ...white,
  moves: [
    ...white.moves,
    {
      from: 'orphan w - -',
      to: 'orphan b - -',
      san: 'e4',
      uci: 'e2e4',
      arrows: [],
      circles: [],
      comment: null,
      nags: [],
      variations: [],
    },
  ],
};

describe('held moves: one definition, the variation walks', () => {
  const orphanKey =
    playerKeys(withOrphan).find((k) => !playerKeys(white).includes(k)) ?? '';

  it('the fixture move is an own move only the graph list holds', () => {
    expect(orphanKey).not.toBe('');
  });

  it('counts, schedules and offers only walked moves', () => {
    const d = day({
      repertoires: [repertoire(withOrphan)],
      ...reviewed(reviewIn(orphanKey, -1), reviewIn(E4, DAY_MS)),
    });
    expect(dueCount(d, NOW)).toBe(0);
    expect(dueReviews(d, NOW)).toEqual([]);
    expect(trainingProgress(d, NOW)).toEqual({
      reviewed: 1,
      due: 0,
      toLearn: 3,
      nextDue: new Date(NOW.getTime() + DAY_MS),
    });
    expect(
      nextDue(
        { ...d, reviews: new Map([[orphanKey, reviewIn(orphanKey, 5)]]) },
        NOW,
      ),
    ).toBeNull();
  });

  it('has nothing left to learn when every walked move is learned', () => {
    const d = day({
      repertoires: [repertoire(withOrphan)],
      ...reviewed(...[E4, NF3, BC4, C3].map((k) => reviewIn(k, DAY_MS))),
    });
    expect(startState(d, 'learn', NOW)).toEqual({ kind: 'nothingLeft' });
  });

  it('has moves left to learn exactly when an untracked move is held', () => {
    const repertoires = [
      repertoire(withOrphan, 'w'),
      repertoire(transposing, 't'),
      repertoire(transposed, 'u'),
      repertoire(black, 'b', false),
    ];
    const all = [...new Set(repertoires.flatMap((r) => playerKeys(r.graph)))];
    const held = new Set(
      repertoires
        .filter((r) => r.active)
        .flatMap((r) => playerKeys(r.graph))
        .filter((k) => k !== orphanKey),
    );
    fc.assert(
      fc.property(fc.subarray(all), (trackedKeys) => {
        const tracked = new Set(trackedKeys);
        const left = [...held].some((k) => !tracked.has(k));
        expect(startState(day({ repertoires, tracked }), 'learn', NOW)).toEqual(
          { kind: left ? 'drill' : 'nothingLeft' },
        );
      }),
    );
  });

  it('is no moves when only an unreached move is held', () => {
    const only: RepertoireGraph = {
      ...withOrphan,
      moves: withOrphan.moves.filter((m) => m.variations.length === 0),
    };
    expect(
      startState(day({ repertoires: [repertoire(only)] }), 'review', NOW),
    ).toEqual({
      kind: 'noMoves',
    });
  });
});

describe('dayStanding, the budget spent (R-300)', () => {
  it('says due moves wait once no Review is left today', () => {
    const progress = { due: 7, nextDue: null };
    expect(dayStanding(progress, new Date(0), 0)).toEqual({
      kind: 'budgetSpent',
      count: 7,
    });
    expect(dayStanding(progress, new Date(0), 1)).toEqual({
      kind: 'due',
      count: 7,
    });
  });

  it('is unchanged when nothing is due', () => {
    expect(dayStanding({ due: 0, nextDue: null }, new Date(0), 0)).toEqual({
      kind: 'dayDone',
      next: null,
    });
  });
});

describe('where the day stands after a session (dayStanding)', () => {
  const progress = (due: number, nextDue: Date | null) => ({ due, nextDue });
  const IN_TEN_MINUTES = new Date('2026-10-25T08:10:00Z');
  /** 23:59 in Vilnius: still today. */
  const LATE_TONIGHT = new Date('2026-10-25T21:59:00Z');
  /** Midnight in Vilnius: the day's end, so tomorrow. */
  const MIDNIGHT = new Date('2026-10-25T22:00:00Z');

  it('names the moves still due now, whatever comes later (R-62)', () => {
    expect(dayStanding(progress(46, MIDNIGHT), MIDNIGHT)).toEqual({
      kind: 'due',
      count: 46,
    });
    expect(dayStanding(progress(1, null), MIDNIGHT)).toEqual({
      kind: 'due',
      count: 1,
    });
  });

  it('names the next review when one comes back before the day ends (R-78)', () => {
    expect(dayStanding(progress(0, IN_TEN_MINUTES), MIDNIGHT)).toEqual({
      kind: 'laterToday',
      next: IN_TEN_MINUTES,
    });
    expect(dayStanding(progress(0, LATE_TONIGHT), MIDNIGHT)).toEqual({
      kind: 'laterToday',
      next: LATE_TONIGHT,
    });
  });

  it('says the day is done when nothing comes back before it ends', () => {
    expect(dayStanding(progress(0, MIDNIGHT), MIDNIGHT)).toEqual({
      kind: 'dayDone',
      next: MIDNIGHT,
    });
    expect(dayStanding(progress(0, null), MIDNIGHT)).toEqual({
      kind: 'dayDone',
      next: null,
    });
  });
});
