import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceLeft, allowanceOf } from './allowance';
import { learnPlan, type LearnFocus } from './learn-plan';
import {
  learnLines,
  learnOutlook,
  learnStart,
  newKeys,
  nextLearnRepertoire,
  repertoireLearn,
  repertoireToLearn,
  toLearnCount,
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

// Two chapters sharing 1. e4 e5 2. Nf3 Nc6 3. Bc4, and a side line.
const italian = graph(
  '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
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
  graph: GRAPHS[id] ?? italian,
  active,
});

/** `a` then `b`, nothing learned, ten new moves a day. */
const BASE: TrainingDay = {
  repertoires: [repertoire('a'), repertoire('b')],
  reviews: new Map(),
  tracked: new Set(),
  knownWithoutLearning: new Set(),
  allowance: allowanceOf({ newPerDay: 10 }),
  limits: { reviews: 20 },
};

/** The start state of moves left and allowed, as decision 11 names it. */
function kindOf(movesLeft: boolean, allowed: boolean): string {
  if (!movesLeft) return 'nothingLeft';
  return allowed ? 'drill' : 'limitReached';
}

/** One repertoire's part of a day: paused or not, its own number, what it taught. */
const part = fc.record({
  active: fc.boolean(),
  own: fc.option(fc.nat(6)),
  taught: fc.nat(6),
});

/** A day over the four repertoires in learn order, without a focus. */
const unfocusedDay = fc
  .record({
    parts: fc.tuple(part, part, part, part),
    newPerDay: fc.nat(6),
    tracked: fc.subarray(ALL_KEYS),
  })
  .map(({ parts, newPerDay, tracked }): TrainingDay => {
    const own: [string, number][] = [];
    const taught: [string, number][] = [];
    parts.forEach((p, i) => {
      const id = IDS[i] ?? '';
      if (p.own !== null) own.push([id, p.own]);
      taught.push([id, p.taught]);
    });
    return {
      repertoires: parts.map((p, i) => repertoire(IDS[i] ?? '', p.active)),
      reviews: new Map(),
      tracked: new Set(tracked),
      knownWithoutLearning: new Set(),
      allowance: allowanceOf({ newPerDay, own, taught }),
      limits: { reviews: 20 },
    };
  });

/** A focus on a repertoire or chapter that may not exist, maybe one line of it. */
const focusArb: fc.Arbitrary<LearnFocus> = fc
  .record({
    repertoireId: fc.constantFrom(...IDS, 'nope'),
    chapterId: fc.constantFrom('c1', 'c2', 'none'),
    lineIndex: fc.option(fc.nat(3)),
  })
  .map(({ repertoireId, chapterId, lineIndex }) =>
    lineIndex === null
      ? { repertoireId, chapterId }
      : { repertoireId, chapterId, lineIndex },
  );

const focusedDay = fc
  .tuple(unfocusedDay, focusArb)
  .map(([d, focus]): TrainingDay => ({ ...d, focus }));

const anyDay = fc.oneof(unfocusedDay, focusedDay);

/** The focus `d` has on `r`, if it names it. */
const focusOn = (
  d: TrainingDay,
  r: TrainingRepertoire,
): LearnFocus | undefined =>
  d.focus?.repertoireId === r.id ? d.focus : undefined;

describe('learnOutlook: each repertoire alone (R-238)', () => {
  it('teaches what its plan alone teaches within its allowance left', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        const outlook = learnOutlook(d);
        expect(outlook.repertoires.map((r) => r.repertoireId)).toEqual(IDS);
        d.repertoires.forEach((r, i) => {
          const focus = focusOn(d, r);
          const limited = learnPlan(
            [r],
            d.tracked,
            () => allowanceLeft(d.allowance, r.id),
            focus,
          );
          const unlimited = learnPlan(
            [r],
            d.tracked,
            () => Number.POSITIVE_INFINITY,
            focus,
          );
          expect(outlook.repertoires[i]).toEqual({
            repertoireId: r.id,
            movesLeft: unlimited.length > 0,
            lines: limited,
          });
        });
      }),
    );
  });

  it('starts as a learn session of it alone would', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        const outlook = learnOutlook(d);
        for (const r of outlook.repertoires)
          expect(repertoireLearn(d, r.repertoireId)).toEqual({
            kind: kindOf(r.movesLeft, r.lines.length > 0),
          });
      }),
    );
  });

  it('has nothing left for an id the day does not hold', () => {
    expect(repertoireLearn(BASE, 'nope')).toEqual({ kind: 'nothingLeft' });
  });

  it('counts within its allowance, above 0 exactly when it can drill (repertoireToLearn)', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        for (const r of learnOutlook(d).repertoires) {
          const count = repertoireToLearn(d, r.repertoireId);
          expect(count).toBeLessThanOrEqual(
            allowanceLeft(d.allowance, r.repertoireId),
          );
          // Learn N new shows exactly when a learn session of it would start.
          expect(count > 0).toBe(
            repertoireLearn(d, r.repertoireId).kind === 'drill',
          );
        }
      }),
    );
  });

  it('counts one repertoire’s new moves left today (repertoireToLearn)', () => {
    // The Caro-Kann holds three Black moves: c6, d5 and Bf5.
    expect(repertoireToLearn(BASE, 'b')).toBe(3);
    expect(repertoireToLearn(BASE, 'nope')).toBe(0);
    const eightTaught: TrainingDay = {
      ...BASE,
      allowance: allowanceOf({ newPerDay: 10, taught: [['b', 8]] }),
    };
    expect(repertoireToLearn(eightTaught, 'b')).toBe(2);
  });
});

describe('learnOutlook: an unscoped session (R-239)', () => {
  it('the hero, the first row that can learn and the session agree', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const outlook = learnOutlook(d);
        const firstAllowed =
          outlook.repertoires.find((r) => r.lines.length > 0) ?? null;
        const next = nextLearnRepertoire(d);
        expect(next).toBe(firstAllowed?.repertoireId ?? null);
        // No Reviews: Today lists the repertoires in learn order.
        const rows = todayRows(d, NOW);
        expect(rows.find((row) => row.toLearn > 0)?.repertoireId ?? null).toBe(
          next,
        );
        expect(learnLines(d)).toEqual(firstAllowed?.lines ?? []);
        expect(toLearnCount(d)).toBe(newKeys(learnLines(d)).length);
      }),
    );
  });

  it('is limit reached exactly when moves are left but none allowed', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const { repertoires } = learnOutlook(d);
        const left = repertoires.some((r) => r.movesLeft);
        const allowed = repertoires.some((r) => r.lines.length > 0);
        expect(learnStart(d)).toEqual({ kind: kindOf(left, allowed) });
      }),
    );
  });
});

describe('learnOutlook: a focused session (R-206)', () => {
  it('teaches only the focus: its repertoire, its chapter, its line', () => {
    fc.assert(
      fc.property(focusedDay, (d) => {
        const focus = d.focus;
        if (focus === undefined) throw new Error('a focused day');
        const lines = learnLines(d);
        for (const line of lines) {
          expect(line.repertoireId).toBe(focus.repertoireId);
          expect(line.chapterId).toBe(focus.chapterId);
        }
        expect(focus.lineIndex === undefined || lines.length <= 1).toBe(true);
        const own = learnOutlook(d).repertoires.find(
          (r) => r.repertoireId === focus.repertoireId,
        );
        expect(lines).toEqual(own?.lines ?? []);
        expect(learnStart(d)).toEqual(repertoireLearn(d, focus.repertoireId));
        expect(nextLearnRepertoire(d)).toBe(
          lines.length > 0 ? focus.repertoireId : null,
        );
      }),
    );
  });

  it('plans other repertoires unfocused, as their own page would', () => {
    const d: TrainingDay = {
      ...BASE,
      focus: { repertoireId: 'a', chapterId: 'none' },
    };
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(repertoireLearn(d, 'a')).toEqual({ kind: 'nothingLeft' });
    expect(repertoireLearn(d, 'b')).toEqual({ kind: 'drill' });
  });
});

describe('learnOutlook: once per day', () => {
  const base = BASE;

  it('is the same outlook for the same day', () => {
    expect(learnOutlook(base)).toBe(learnOutlook(base));
  });

  it('is a new outlook for a day caught up with a learned move', () => {
    const [first = ''] = newKeys(learnLines(base));
    const caught = withLearned(
      base,
      [{ key: first, repertoireId: 'a', at: NOW }],
      new Date('2026-11-28T22:00:00Z'),
    );
    expect(learnOutlook(caught)).not.toBe(learnOutlook(base));
    expect(newKeys(learnLines(caught))).not.toContain(first);
    expect(newKeys(learnLines(base))).toContain(first);
  });
});
