import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  moveKey,
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import {
  buildQueue,
  QUEUE_LIMITS,
  type QueueInput,
  type QueueLimits,
  reviewLimits,
} from './queue';
import {
  DAY_MS,
  grade,
  startReview,
  type Outcome,
  type ReviewState,
} from './schedule';

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

const now = new Date('2026-10-16T08:00:00Z');
function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}
const white = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
const black = graph('1. e4 c6 2. d4 d5 *', 'black');

// Black answers 1... Nf6 to each of White's twenty first moves, then 2... Nd5.
const FIRST_MOVES = [
  'd4',
  'c4',
  'Nf3',
  'Nc3',
  'a3',
  'a4',
  'b3',
  'b4',
  'c3',
  'd3',
  'e3',
  'f3',
  'f4',
  'g3',
  'g4',
  'h3',
  'h4',
  'Na3',
  'Nh3',
];
const wide = graph(
  `1. e4 ${FIRST_MOVES.map((m) => `(1. ${m} Nf6)`).join(' ')} 1... Nf6 2. e5 Nd5 *`,
  'black',
);

const input = (
  repertoires: QueueInput['repertoires'],
  reviews: ReadonlyMap<string, ReviewState> = new Map(),
): QueueInput => ({ repertoires, reviews });

/** A Review for `key` whose first review fell due `daysAgo` days before now. */
const dueReview = (key: string, daysAgo: number): ReviewState =>
  startReview(key, new Date(now.getTime() - (daysAgo + 1) * DAY_MS));

/** A Review due a day ago for every player move of `graphs`, by key. */
const allDueIn = (...graphs: RepertoireGraph[]): Map<string, ReviewState> =>
  new Map(graphs.flatMap(playerKeys).map((k) => [k, dueReview(k, 1)] as const));

/** The queue for limits that are valid; a refusal fails the test. */
function queueOf(queueInput: QueueInput, at: Date, limits?: QueueLimits) {
  const r = buildQueue(queueInput, at, limits);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value;
}

describe('queue limits (R-62)', () => {
  const keys = playerKeys(wide);
  const allDue = new Map(keys.map((k, i) => [k, dueReview(k, i + 1)]));
  const wideInput = (): QueueInput =>
    input([{ id: 'r1', graph: wide, paused: false }], allDue);

  it('defaults to 20 reviews a session', () => {
    expect(QUEUE_LIMITS).toEqual({ reviews: 20 });
  });

  it('takes the session size as input', () => {
    const q = queueOf(wideInput(), now, { reviews: 10 });
    expect(q.reviews).toHaveLength(10);
  });

  it('accepts a limit from 0 to 100', () => {
    for (const reviews of [0, 10, 55, 100]) {
      expect(buildQueue(wideInput(), now, { reviews }).ok).toBe(true);
    }
  });

  it('refuses a limit outside 0 to 100 or not whole', () => {
    for (const reviews of [101, -1, -20, 20.5, Number.NaN]) {
      expect(buildQueue(wideInput(), now, { reviews })).toEqual({
        ok: false,
        refusal: { reason: 'queue.invalidLimit', limit: 'reviews' },
      });
    }
  });

  it('asks nothing once the budget is spent (R-300)', () => {
    expect(queueOf(wideInput(), now, { reviews: 0 }).reviews).toEqual([]);
  });

  it('limits every scope to the budget left today (R-300, reversing R-278)', () => {
    expect(reviewLimits(30, 0)).toEqual({ reviews: 30 });
    expect(reviewLimits(30, 12)).toEqual({ reviews: 18 });
    expect(reviewLimits(30, 45)).toEqual({ reviews: 0 });
  });

  /** The reviews after grading every key of `batch` with `outcome` at `at`. */
  const graded = (
    batch: readonly { readonly key: string }[],
    outcome: (key: string) => Outcome,
    at: Date,
  ): Map<string, ReviewState> => {
    const next = new Map(allDue);
    for (const { key } of batch) {
      next.set(key, grade(must(allDue.get(key)), outcome(key), at));
    }
    return next;
  };

  it('continues a session: graded reviews are no longer due, so the next batch holds other moves', () => {
    const first = queueOf(wideInput(), now);
    expect(first.reviews).toHaveLength(QUEUE_LIMITS.reviews);
    const seen = new Set(first.reviews.map((i) => i.key));
    const next = queueOf(
      input(
        [{ id: 'r1', graph: wide, paused: false }],
        graded(first.reviews, () => 'pass', now),
      ),
      now,
    );
    expect(next.reviews.map((i) => i.key)).toEqual(
      keys.filter((k) => !seen.has(k)),
    );
  });

  it('continues a session with a lapsed move once it is due again (R-78)', () => {
    const first = queueOf(wideInput(), now);
    const lapsed = must(first.reviews[0]).key;
    const reviews = graded(
      first.reviews,
      (key) => (key === lapsed ? 'lapse' : 'pass'),
      now,
    );
    const dueAgain = must(reviews.get(lapsed)).fsrs.due;
    expect(dueAgain.getTime() - now.getTime()).toBeLessThan(3_600_000);
    const next = queueOf(
      input([{ id: 'r1', graph: wide, paused: false }], reviews),
      dueAgain,
    );
    expect(next.reviews.map((i) => i.key)).toContain(lapsed);
  });
});

describe('buildQueue', () => {
  it('offers no move without a Review', () => {
    const q = queueOf(input([{ id: 'r1', graph: white, paused: false }]), now);
    expect(q.reviews).toEqual([]);
  });

  it('describes each item by key, repertoire, position and move', () => {
    const first = must(white.moves[0]);
    const key = moveKey(first.from, 'e4');
    const q = queueOf(
      input(
        [{ id: 'r1', graph: white, paused: false }],
        new Map([[key, dueReview(key, 1)]]),
      ),
      now,
    );
    expect(q.reviews).toEqual([
      { key, repertoireId: 'r1', fromKey: first.from, san: 'e4' },
    ]);
  });

  it('offers a Review due exactly now, but not one due later', () => {
    const [e4, nf3, bc4] = playerKeys(white).map(must);
    const reviews = new Map([
      [must(e4), startReview(must(e4), new Date(now.getTime() - DAY_MS))],
      [must(nf3), startReview(must(nf3), now)],
      [must(bc4), startReview(must(bc4), new Date(now.getTime() + DAY_MS))],
    ]);
    const q = queueOf(
      input([{ id: 'r1', graph: white, paused: false }], reviews),
      now,
    );
    expect(q.reviews.map((i) => i.san)).toEqual(['e4']);
  });

  it('orders reviews by due date and caps them', () => {
    const keys = playerKeys(wide);
    expect(keys).toHaveLength(QUEUE_LIMITS.reviews + 1);
    // The later a move comes in the graph, the longer it has been due.
    const reviews = new Map(keys.map((k, i) => [k, dueReview(k, i + 1)]));
    const q = queueOf(
      input([{ id: 'r1', graph: wide, paused: false }], reviews),
      now,
    );
    expect(q.reviews.map((i) => i.key)).toEqual(
      [...keys].reverse().slice(0, QUEUE_LIMITS.reviews),
    );
  });

  it('skips repertoires excluded from training (a paused assignment)', () => {
    const q = queueOf(
      input(
        [
          { id: 'r1', graph: white, paused: true },
          { id: 'r2', graph: black, paused: false },
        ],
        allDueIn(white, black),
      ),
      now,
    );
    expect(q.reviews.map((i) => i.repertoireId)).toEqual(['r2', 'r2']);
  });

  it('shows the same review key once even if two repertoires hold it', () => {
    const q = queueOf(
      input(
        [
          { id: 'a', graph: white, paused: false },
          { id: 'b', graph: white, paused: false },
        ],
        allDueIn(white),
      ),
      now,
    );
    expect(q.reviews.map((i) => i.repertoireId)).toEqual(['a', 'a', 'a']);
  });

  it('takes a move shared by two variations once', () => {
    const twoVariations = graph(
      '1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nf3 *',
      'white',
    );
    const q = queueOf(
      input(
        [{ id: 'r1', graph: twoVariations, paused: false }],
        allDueIn(twoVariations),
      ),
      now,
    );
    expect(q.reviews.map((i) => i.san)).toEqual(['e4', 'Nf3', 'Nf3']);
    expect(new Set(q.reviews.map((i) => i.key)).size).toBe(3);
  });

  it('offers a player move that returns to an earlier position', () => {
    const back = graph('1. Nf3 Nf6 2. Ng1 Ng8 *', 'black');
    const q = queueOf(
      input([{ id: 'r1', graph: back, paused: false }], allDueIn(back)),
      now,
    );
    expect(q.reviews.map((i) => i.san)).toEqual(['Nf6', 'Ng8']);
  });

  it('keeps answers from different sides apart', () => {
    const q = queueOf(
      input(
        [
          { id: 'w', graph: white, paused: false },
          { id: 'b', graph: black, paused: false },
        ],
        allDueIn(white, black),
      ),
      now,
    );
    expect(q.reviews.map((i) => `${i.repertoireId}:${i.san}`)).toEqual([
      'w:e4',
      'w:Nf3',
      'w:Bc4',
      'b:c6',
      'b:d5',
    ]);
  });

  it('walks a heavily transposing repertoire without enumerating its lines', () => {
    // Abstract positions, alternately White and Black to move; two moves lead
    // from each to the next, so the variation has 2^40 lines: enumerating them
    // never finishes, so the timeout is only a sanity bound.
    const at = (i: number) => `p${String(i)} ${i % 2 === 0 ? 'w' : 'b'}`;
    const moves = Array.from({ length: 40 }, (_, i) =>
      ['a', 'b'].map((letter) => ({
        from: at(i),
        to: at(i + 1),
        san: `${letter}${String(i)}`,
        uci: '',
        arrows: [],
        circles: [],
        comment: null,
        nags: [],
        variations: ['c1'],
      })),
    ).flat();
    const diamond: RepertoireGraph = {
      side: 'white',
      variations: [
        {
          id: 'c1',
          rootKey: at(0),
          intro: null,
          nameSource: { kind: 'index', number: 1 },
        },
      ],
      moves,
    };
    const keys = playerKeys(diamond);
    expect(keys).toHaveLength(40);
    // Every player move but the deepest second choice has a review not yet due.
    const deepest = moveKey(at(38), 'b38');
    const reviews = new Map(
      keys.map(
        (k) =>
          [k, k === deepest ? dueReview(k, 1) : startReview(k, now)] as const,
      ),
    );
    const q = queueOf(
      input([{ id: 'r1', graph: diamond, paused: false }], reviews),
      now,
    );
    expect(q.reviews.map((i) => i.san)).toEqual(['b38']);
  }, 60_000);

  it('fills up to the session size and never past it', () => {
    expect(() => {
      fc.assert(
        fc.property(
          fc.nat(5),
          fc.integer({ min: 10, max: 100 }),
          (daysAgo, sessionSize) => {
            const reviews = new Map(
              playerKeys(wide)
                .slice(0, 12)
                .map((k) => [k, dueReview(k, daysAgo)]),
            );
            const q = queueOf(
              input([{ id: 'r1', graph: wide, paused: false }], reviews),
              now,
              { reviews: sessionSize },
            );
            return q.reviews.length === Math.min(12, sessionSize);
          },
        ),
      );
    }).not.toThrow();
  });
});

describe('real games set the order (R-315)', () => {
  const keys = playerKeys(wide);
  const fromOf = (key: string): string => key.split('|')[0] ?? '';
  // The earlier a key, the longer overdue: the lowest retrievability first.
  const reviews = new Map(keys.map((k, i) => [k, dueReview(k, 30 - i)]));
  const ordered = (priority?: QueueInput['priority']): string[] =>
    queueOf(
      {
        repertoires: [{ id: 'r1', graph: wide, paused: false }],
        reviews,
        ...(priority === undefined ? {} : { priority }),
      },
      now,
      { reviews: 100 },
    ).reviews.map((i) => i.key);
  const r300 = ordered();
  const a = must(keys[5]);
  const b = must(keys[9]);
  const c = must(keys[12]);
  const d = must(keys[15]);

  it('keeps R-300 order without games', () => {
    expect(ordered({ mistakes: new Map(), frequency: new Map() })).toEqual(
      r300,
    );
    expect(r300[0]).toBe(keys[0]);
  });

  it('asks real-game mistakes first, the most weighted first', () => {
    const order = ordered({
      mistakes: new Map([
        [a, 0.5],
        [b, 2],
      ]),
      frequency: new Map([[fromOf(c), 50]]),
    });
    expect(order.slice(0, 3)).toEqual([b, a, c]);
  });

  it('then moves whose position came up, the most frequent first, the most at risk among equals', () => {
    const order = ordered({
      mistakes: new Map(),
      frequency: new Map([
        [fromOf(c), 1],
        [fromOf(d), 3],
      ]),
    });
    expect(order.slice(0, 2)).toEqual([d, c]);
    expect(order.slice(2)).toEqual(r300.filter((k) => k !== c && k !== d));
  });

  it('holds the same moves in any order', () => {
    const weight = fc.double({ min: 0, max: 5, noNaN: true });
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom(...keys), weight)),
        (weights) => {
          const order = ordered({
            mistakes: new Map(weights),
            frequency: new Map(),
          });
          expect([...order].sort()).toEqual([...r300].sort());
        },
      ),
    );
  });
});
