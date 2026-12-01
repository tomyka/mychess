import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { ok, refuse } from '../result';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceLeft, allowanceOf } from './allowance';
import {
  VARIATION_REFUSALS,
  variationOwnKeys,
  variationStates,
} from './variation-learning';
import type { LearnFocus } from './learn-plan';
import {
  learnLines,
  learnOutlook,
  learnStart,
  newKeys,
  nextLearn,
  repertoireLearning,
  toLearnCount,
  type LearnDay,
} from './learn-outlook';
import type { TrainingRepertoire } from './scope';
import { todayRows } from './today-rows';
import { withLearned, type TrainingDay } from './training-day';

const NOW = new Date('2026-11-29T08:00:00Z');

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Two variations sharing 1. e4 e5 2. Nf3 Nc6 3. Bc4, and a side line.
const italian = graph(
  '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [ONE = '', TWO = ''] = italian.variations.map((c) => c.id);
// One variation of twelve White moves: more than the old ten a day.
const queens = graph(
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 *',
  'white',
);
// 1. c4 e6 2. d4 Nf6 reaches the position of 1. d4 Nf6 2. c4 e6: both
// repertoires hold 3. Nc3.
const transposing = graph('1. d4 Nf6 2. c4 e6 3. Nc3 *', 'white');
const transposed = graph('1. c4 e6 2. d4 Nf6 3. Nc3 *', 'white');
const caroKann = graph('1. e4 c6 2. d4 d5 3. e5 Bf5 *', 'black');

const GRAPHS: Readonly<Record<string, RepertoireGraph>> = {
  a: italian,
  t: transposing,
  u: transposed,
  b: caroKann,
};
const IDS = Object.keys(GRAPHS);
const ALL_KEYS = [
  ...new Set(Object.values(GRAPHS).flatMap((g) => playerKeys(g))),
];

const repertoire = (id: string, active = true): TrainingRepertoire => ({
  id,
  graph: GRAPHS[id] ?? queens,
  active,
});

/** `a` then `b`, nothing learned, one variation a day, nothing open. */
const BASE: TrainingDay = {
  repertoires: [repertoire('a'), repertoire('b')],
  reviews: new Map(),
  tracked: new Set(),
  knownWithoutLearning: new Set(),
  allowance: allowanceOf({ variationsPerDay: 1 }),
  openVariations: new Map(),
  limits: { reviews: 20 },
};

/** Where a session of `id` alone starts on `d`. */
const startIn = (d: LearnDay, id: string) => repertoireLearning(d, id).start;
/** The variation a session of `id` alone teaches on `d`. */
const variationIn = (d: LearnDay, id: string) =>
  repertoireLearning(d, id).variationId;
/** Each variation of `id` with whether it may be learned on `d`. */
const statesIn = (d: LearnDay, id: string) =>
  repertoireLearning(d, id).learnStates;
/** The repertoire a learn session of `d` teaches. */
const nextRepertoire = (d: LearnDay) => nextLearn(d)?.repertoireId ?? null;

/** `BASE` over the Italian alone, with `over` on top. */
const italianDay = (over: Partial<LearnDay> = {}): LearnDay => ({
  ...BASE,
  repertoires: [repertoire('a')],
  ...over,
});

describe('learning one variation (R-269, R-270)', () => {
  it('teaches the first variation whole when nothing is open and a start is left', () => {
    const d = italianDay();
    expect(learnStart(d)).toEqual({ kind: 'drill' });
    expect(learnLines(d).every((l) => l.variationId === ONE)).toBe(true);
    expect(new Set(newKeys(learnLines(d)))).toEqual(
      new Set(variationOwnKeys(italian, ONE)),
    );
    expect(toLearnCount(d)).toBe(variationOwnKeys(italian, ONE).length);
  });

  it('has no daily cut, even above the old ten moves', () => {
    const d: LearnDay = { ...BASE, repertoires: [repertoire('q')] };
    expect(toLearnCount(d)).toBe(12);
  });

  it('refuses a focus on another variation while one is in progress', () => {
    const d = italianDay({
      openVariations: new Map([['a', ONE]]),
      focus: { repertoireId: 'a', variationId: TWO },
    });
    expect(learnStart(d)).toEqual({
      kind: 'variationInProgress',
      refusal: { reason: VARIATION_REFUSALS.inProgress, variationId: ONE },
    });
    expect(learnLines(d)).toEqual([]);
    expect(nextRepertoire(d)).toBeNull();
  });

  it('is limit reached with no start left and nothing open', () => {
    const d = italianDay({
      allowance: allowanceOf({ variationsPerDay: 1, started: [['a', 1]] }),
    });
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
    expect(startIn(d, 'a')).toEqual({ kind: 'limitReached' });
    expect(learnLines(d)).toEqual([]);
  });

  it('continues the open variation with no start left', () => {
    const d = italianDay({
      allowance: allowanceOf({ variationsPerDay: 1, started: [['a', 1]] }),
      openVariations: new Map([['a', TWO]]),
    });
    expect(learnStart(d)).toEqual({ kind: 'drill' });
    expect(learnLines(d).map((l) => l.variationId)).toEqual([TWO]);
    expect(variationIn(d, 'a')).toBe(TWO);
  });

  it('has nothing left once every move is tracked', () => {
    const d = italianDay({ tracked: new Set(playerKeys(italian)) });
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(variationIn(d, 'a')).toBeNull();
  });

  it('has nothing left for a focus on a variation the repertoire does not hold', () => {
    const d = italianDay({ focus: { repertoireId: 'a', variationId: 'gone' } });
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(variationIn(d, 'a')).toBe('gone');
  });

  it('lets a variation start whose moves were tracked through another (R-270)', () => {
    const viaOne = new Set(variationOwnKeys(italian, ONE));
    const d = italianDay({ tracked: viaOne });
    expect(statesIn(d, 'a')[TWO]).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
    expect(variationIn(d, 'a')).toBe(TWO);
  });
});

describe('the next repertoire to learn (R-145, R-273)', () => {
  it('skips a repertoire with no start left and nothing open', () => {
    const d: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ variationsPerDay: 1, started: [['a', 1]] }),
    };
    expect(nextRepertoire(d)).toBe('b');
    expect(learnLines(d).map((l) => l.repertoireId)).toEqual(['b']);
    expect(learnStart(d)).toEqual({ kind: 'drill' });
  });

  it('picks the first in learn order when both may start', () => {
    expect(nextRepertoire(BASE)).toBe('a');
  });

  it('skips a paused repertoire and one set to 0', () => {
    const paused: LearnDay = {
      ...BASE,
      repertoires: [repertoire('a', false), repertoire('b')],
    };
    expect(nextRepertoire(paused)).toBe('b');
    const zero: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ variationsPerDay: 1, own: [['a', 0]] }),
    };
    expect(nextRepertoire(zero)).toBe('b');
  });

  it('is limit reached when every repertoire with moves used its starts', () => {
    const d: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ variationsPerDay: 0 }),
    };
    expect(nextRepertoire(d)).toBeNull();
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
    expect(toLearnCount(d)).toBe(0);
  });
});

describe('repertoireLearning: each variation’s Learn variation (R-270, R-275)', () => {
  it('continues the open variation and refuses the others, naming it', () => {
    const d = italianDay({ openVariations: new Map([['a', ONE]]) });
    expect(statesIn(d, 'a')).toEqual({
      [ONE]: {
        ok: true,
        value: {
          kind: 'continue',
          count: variationOwnKeys(italian, ONE).length,
        },
      },
      [TWO]: {
        ok: false,
        refusal: { reason: VARIATION_REFUSALS.inProgress, variationId: ONE },
      },
    });
  });

  it('is empty for a paused repertoire and one the day does not hold', () => {
    const d = italianDay({ repertoires: [repertoire('a', false)] });
    expect(statesIn(d, 'a')).toEqual({});
    expect(statesIn(BASE, 'nope')).toEqual({});
  });
});

/** One repertoire's part of a day: paused or not, its own number, its starts, its open variation. */
const part = fc.record({
  active: fc.boolean(),
  own: fc.option(fc.nat(2)),
  started: fc.nat(2),
  open: fc.option(fc.constantFrom('first', 'second', 'gone')),
});

/** The id of the variation `which` names in `id`'s graph. */
const variationOf = (id: string, which: string): string => {
  const variations = (GRAPHS[id] ?? queens).variations;
  if (which === 'first') return variations[0]?.id ?? 'gone';
  if (which === 'second') return variations[1]?.id ?? 'gone';
  return which;
};

/** A day over the four repertoires in learn order, without a focus. */
const unfocusedDay = fc
  .record({
    parts: fc.tuple(part, part, part, part),
    variationsPerDay: fc.nat(2),
    tracked: fc.subarray(ALL_KEYS),
  })
  .map(({ parts, variationsPerDay, tracked }): TrainingDay => {
    const own: [string, number][] = [];
    const started: [string, number][] = [];
    const open = new Map<string, string>();
    parts.forEach((p, i) => {
      const id = IDS[i] ?? '';
      if (p.own !== null) own.push([id, p.own]);
      started.push([id, p.started]);
      if (p.open !== null) open.set(id, variationOf(id, p.open));
    });
    return {
      ...BASE,
      repertoires: parts.map((p, i) => repertoire(IDS[i] ?? '', p.active)),
      tracked: new Set(tracked),
      allowance: allowanceOf({ variationsPerDay, own, started }),
      openVariations: open,
    };
  });

/** A focus on a repertoire or variation that may not exist. */
const focusArb: fc.Arbitrary<LearnFocus> = fc
  .record({
    repertoireId: fc.constantFrom(...IDS, 'nope'),
    variation: fc.constantFrom('first', 'second', 'gone'),
  })
  .map(({ repertoireId, variation }) => ({
    repertoireId,
    variationId: variationOf(repertoireId, variation),
  }));

const focusedDay = fc
  .tuple(unfocusedDay, focusArb)
  .map(([d, focus]): TrainingDay => ({ ...d, focus }));

const anyDay = fc.oneof(unfocusedDay, focusedDay);

/** Variation learning's answer for `r` on `d`. */
const variationsOf = (d: LearnDay, r: TrainingRepertoire) =>
  variationStates({
    graph: r.graph,
    repertoireId: r.id,
    tracked: d.tracked,
    open: d.openVariations,
    startsLeft: allowanceLeft(d.allowance, r.id),
  });

/** The variation `d` would teach in `r`: its focus there, else its toLearn. */
const expectedVariation = (
  d: LearnDay,
  r: TrainingRepertoire,
): string | null =>
  d.focus?.repertoireId === r.id
    ? d.focus.variationId
    : variationsOf(d, r).toLearn;

describe('learnOutlook: each repertoire alone', () => {
  it('answers each variation as variationStates, and teaches the variation it would learn', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        for (const r of d.repertoires) {
          const states = statesIn(d, r.id);
          const expected = r.active
            ? Object.fromEntries(variationsOf(d, r).states)
            : {};
          expect(states).toEqual(expected);
          const variationId = r.active ? expectedVariation(d, r) : null;
          expect(variationIn(d, r.id)).toBe(variationId);
        }
      }),
    );
  });
});

describe('learnOutlook: an unscoped session (R-239, R-273)', () => {
  it('the hero, the first row that can learn and the session agree', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const next = nextRepertoire(d);
        const drilling = d.repertoires.find(
          (r) => startIn(d, r.id).kind === 'drill',
        );
        expect(next).toBe(drilling?.id ?? null);
        // No Reviews: Today lists the repertoires in learn order.
        const rows = todayRows(d, NOW);
        expect(
          rows.find((row) => row.action?.kind === 'learn')?.repertoireId ??
            null,
        ).toBe(next);
        const variationId = next === null ? null : variationIn(d, next);
        expect(learnLines(d).every((l) => l.variationId === variationId)).toBe(
          true,
        );
        expect(toLearnCount(d)).toBe(newKeys(learnLines(d)).length);
      }),
    );
  });

  it('drills, else is limit reached when some repertoire is, else nothing left', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const kinds = d.repertoires.map((r) => startIn(d, r.id).kind);
        const expected = kinds.includes('drill')
          ? 'drill'
          : kinds.includes('limitReached')
            ? 'limitReached'
            : 'nothingLeft';
        expect(learnStart(d)).toEqual({ kind: expected });
      }),
    );
  });
});

describe('nextLearn: the hero’s repertoire and variation (R-239, R-273)', () => {
  it('names the session’s repertoire with the variation it teaches', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        const next = nextLearn(d);
        const lines = learnLines(d);
        expect(next === null).toBe(lines.length === 0);
        if (next === null) return;
        expect(next.variationId).toBe(variationIn(d, next.repertoireId));
        for (const line of lines) {
          expect(line.repertoireId).toBe(next.repertoireId);
          expect(line.variationId).toBe(next.variationId);
        }
      }),
    );
  });

  it('is the first repertoire’s first variation on a fresh day', () => {
    expect(nextLearn(BASE)).toEqual({ repertoireId: 'a', variationId: ONE });
  });
});

/** The Italian with `started` variations started today of `own` a day. */
const startedDay = (started: number, own = 1, over: Partial<LearnDay> = {}) =>
  italianDay({
    allowance: allowanceOf({
      variationsPerDay: 1,
      own: [
        ['a', own],
        ['b', 5],
      ],
      started: [
        ['a', started],
        ['b', 9],
      ],
    }),
    ...over,
  });

describe('repertoireLearning: one repertoire’s learning (R-269, R-270)', () => {
  it('starts its first variation on a fresh day', () => {
    expect(repertoireLearning(startedDay(0), 'a')).toEqual({
      start: { kind: 'drill' },
      variationId: ONE,
      learnStates: {
        [ONE]: ok({
          kind: 'start',
          count: variationOwnKeys(italian, ONE).length,
        }),
        [TWO]: ok({
          kind: 'start',
          count: variationOwnKeys(italian, TWO).length,
        }),
      },
      variationsPerDay: 1,
      limitReached: false,
    });
  });

  it('gives its own variations a day, and a second start under 2 a day (R-238)', () => {
    const learning = repertoireLearning(startedDay(1, 2), 'a');
    expect(learning.variationsPerDay).toBe(2);
    expect(learning.learnStates[ONE]).toEqual(
      ok({ kind: 'start', count: variationOwnKeys(italian, ONE).length }),
    );
    expect(learning.limitReached).toBe(false);
  });

  it('starts no variation under 0 a day: review only', () => {
    const learning = repertoireLearning(startedDay(0, 0), 'a');
    expect(learning.variationsPerDay).toBe(0);
    expect(learning.learnStates[ONE]).toEqual(
      refuse(VARIATION_REFUSALS.noneLeftToday),
    );
    expect(learning.limitReached).toBe(true);
  });

  it('says today’s variations are used while moves are left (decision 11)', () => {
    expect(repertoireLearning(startedDay(1), 'a')).toEqual({
      start: { kind: 'limitReached' },
      variationId: ONE,
      learnStates: {
        [ONE]: refuse(VARIATION_REFUSALS.noneLeftToday),
        [TWO]: refuse(VARIATION_REFUSALS.noneLeftToday),
      },
      variationsPerDay: 1,
      limitReached: true,
    });
  });

  it('continues the open variation with today’s variation used, with no limit, and locks the others on it', () => {
    const open = new Map([['a', TWO]]);
    expect(
      repertoireLearning(startedDay(1, 1, { openVariations: open }), 'a'),
    ).toEqual({
      start: { kind: 'drill' },
      variationId: TWO,
      learnStates: {
        [ONE]: refuse(VARIATION_REFUSALS.inProgress, { variationId: TWO }),
        [TWO]: ok({
          kind: 'continue',
          count: variationOwnKeys(italian, TWO).length,
        }),
      },
      variationsPerDay: 1,
      limitReached: false,
    });
  });

  it('has nothing left for a repertoire the day does not hold', () => {
    expect(repertoireLearning(BASE, 'nope')).toEqual({
      start: { kind: 'nothingLeft' },
      variationId: null,
      learnStates: {},
      variationsPerDay: 1,
      limitReached: false,
    });
  });

  it('refuses every variation with new moves for the limit when the limit is reached, so the limit line speaks for them', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        for (const r of d.repertoires) {
          const learning = repertoireLearning(d, r.id);
          expect(learning.limitReached).toBe(
            learning.start.kind === 'limitReached',
          );
          if (!learning.limitReached) continue;
          for (const c of r.graph.variations) {
            const fresh = variationOwnKeys(r.graph, c.id).some(
              (key) => !d.tracked.has(key),
            );
            const state = learning.learnStates[c.id];
            expect(state).toEqual(
              fresh
                ? refuse(VARIATION_REFUSALS.noneLeftToday)
                : refuse(VARIATION_REFUSALS.nothingNew),
            );
          }
        }
      }),
    );
  });

  it('refuses a variation for the limit only when the limit is reached, unfocused', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        for (const r of d.repertoires) {
          const learning = repertoireLearning(d, r.id);
          const refusedForLimit = Object.values(learning.learnStates).some(
            (s) =>
              !s.ok && s.refusal.reason === VARIATION_REFUSALS.noneLeftToday,
          );
          expect(refusedForLimit).toBe(learning.limitReached);
        }
      }),
    );
  });
});

describe('learnOutlook: a focused session (R-272)', () => {
  it('teaches only the focus variation and starts as its repertoire does', () => {
    fc.assert(
      fc.property(focusedDay, (d) => {
        const focus = d.focus;
        if (focus === undefined) throw new Error('a focused day');
        const lines = learnLines(d);
        for (const line of lines) {
          expect(line.repertoireId).toBe(focus.repertoireId);
          expect(line.variationId).toBe(focus.variationId);
        }
        expect(learnStart(d)).toEqual(startIn(d, focus.repertoireId));
        expect(nextRepertoire(d)).toBe(
          lines.length > 0 ? focus.repertoireId : null,
        );
      }),
    );
  });

  it('plans other repertoires unfocused, as their own page would', () => {
    const d: TrainingDay = {
      ...BASE,
      focus: { repertoireId: 'a', variationId: 'none' },
    };
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(startIn(d, 'a')).toEqual({ kind: 'nothingLeft' });
    expect(startIn(d, 'b')).toEqual({ kind: 'drill' });
  });
});

describe('learnOutlook: once per day', () => {
  it('is the same outlook for the same day', () => {
    expect(learnOutlook(BASE)).toBe(learnOutlook(BASE));
  });

  it('is a new outlook for a day caught up with a learned move', () => {
    const [first = ''] = newKeys(learnLines(BASE));
    const caught = withLearned(
      BASE,
      [{ key: first, repertoireId: 'a', variationId: ONE, at: NOW }],
      new Date('2026-11-28T22:00:00Z'),
    );
    expect(learnOutlook(caught)).not.toBe(learnOutlook(BASE));
    expect(newKeys(learnLines(caught))).not.toContain(first);
    expect(newKeys(learnLines(BASE))).toContain(first);
    // The variation it opened continues with the day's one start used.
    expect(variationIn(caught, 'a')).toBe(ONE);
    expect(learnStart(caught)).toEqual({ kind: 'drill' });
  });
});
