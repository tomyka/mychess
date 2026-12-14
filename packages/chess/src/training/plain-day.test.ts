/**
 * A training day as plain data and back: every field survives the round
 * trip, as sent (a structured clone) or as JSON, the plain data holds no
 * Map or Set, and what is not a day is refused on the way in.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceOf } from './allowance';
import { dayFromPlain, dayToPlain } from './plain-day';
import { startReview, type ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';
import type { TrainingDay } from './training-day';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const REPERTOIRES: readonly TrainingRepertoire[] = [
  {
    id: 'r1',
    graph: graph(
      '1. d4 d5 2. Bf4 Nf6 3. e3 *\n\n1. d4 Nf6 2. Bf4 g6 *',
      'white',
    ),
    paused: false,
  },
  { id: 'r2', graph: graph('1. e4 c5 2. Nf3 e6 *', 'black'), paused: true },
];
const IDS = [...REPERTOIRES.map((r) => r.id), 'gone'];
const KEYS = [...new Set(REPERTOIRES.flatMap((r) => playerKeys(r.graph)))];

const NOW = new Date('2026-06-01T08:00:00Z');
const instant = fc.date({
  min: new Date('2026-01-01T00:00:00Z'),
  max: new Date('2027-01-01T00:00:00Z'),
  noInvalidDate: true,
});
const byRepertoire = <T>(value: fc.Arbitrary<T>) =>
  fc.uniqueArray(fc.tuple(fc.constantFrom(...IDS), value), {
    selector: ([id]) => id,
  });

const fromKeyOf = (key: string): string => key.split('|')[0] ?? key;

/** Keys drawn from `key`, each once, with a game weight (R-315). */
const weights = (key: fc.Arbitrary<string>) =>
  fc.uniqueArray(fc.tuple(key, fc.double({ min: 0, max: 50, noNaN: true })), {
    selector: ([k]) => k,
  });

/** How one Review is drawn: when, its due date, its Lapses, and whether it was ever reviewed. */
const reviewShape = fc.record({
  held: fc.boolean(),
  at: instant,
  due: instant,
  lapses: fc.array(instant, { maxLength: 3 }),
  neverReviewed: fc.boolean(),
});
type ReviewShape = typeof reviewShape extends fc.Arbitrary<infer T> ? T : never;

/** A Review of `key` drawn as `shape`: with or without Lapses and a last review. */
function reviewOf(key: string, shape: ReviewShape): ReviewState {
  const review = startReview(key, shape.at);
  const fsrs = { ...review.fsrs, due: shape.due };
  if (shape.neverReviewed) delete fsrs.last_review;
  return { ...review, fsrs, lapses: shape.lapses };
}

/** Any training day over the two repertoires, without a focus. */
const anyDay: fc.Arbitrary<TrainingDay> = fc
  .record({
    tracked: fc.subarray(KEYS),
    reviewed: fc.array(reviewShape),
    known: fc.array(fc.boolean()),
    variationsPerDay: fc.nat(5),
    own: byRepertoire(fc.nat(5)),
    started: byRepertoire(fc.nat(9)),
    open: byRepertoire(fc.constantFrom('c1', 'c2', 'c9')),
    reviews: fc.integer({ min: 0, max: 100 }),
    mistakes: weights(fc.constantFrom(...KEYS)),
    frequency: weights(fc.constantFrom(...KEYS.map(fromKeyOf))),
  })
  .map((p): TrainingDay => {
    const shaped = p.tracked.flatMap((key, i) => {
      const shape = p.reviewed[i];
      return shape === undefined || shape.held ? [[key, shape] as const] : [];
    });
    return {
      repertoires: REPERTOIRES,
      reviews: new Map(
        shaped.map(([key, shape]) => [
          key,
          shape === undefined ? startReview(key, NOW) : reviewOf(key, shape),
        ]),
      ),
      tracked: new Set(p.tracked),
      skippedLearnPass: new Set(p.tracked.filter((_, i) => p.known[i])),
      allowance: allowanceOf({
        variationsPerDay: p.variationsPerDay,
        own: p.own,
        started: p.started,
      }),
      openVariations: new Map(p.open),
      limits: { reviews: p.reviews },
      priority: {
        mistakes: new Map(p.mistakes),
        frequency: new Map(p.frequency),
      },
    };
  });

/** Whether `value` holds a Map or a Set anywhere: not plain data. */
function holdsCollection(value: unknown): boolean {
  if (value instanceof Map || value instanceof Set) return true;
  if (value === null || typeof value !== 'object') return false;
  return Object.values(value).some(holdsCollection);
}

describe('a training day as plain data and back (#408)', () => {
  it('decodes to the day it encoded, sent as a structured clone or as JSON', () => {
    fc.assert(
      fc.property(anyDay, (day) => {
        const plain = dayToPlain(day);
        expect(holdsCollection(plain)).toBe(false);
        expect(dayFromPlain(plain, day.repertoires)).toEqual(day);
        const cloned = structuredClone(plain);
        expect(dayFromPlain(cloned, day.repertoires)).toEqual(day);
        const json: unknown = JSON.parse(JSON.stringify(plain));
        expect(dayFromPlain(json, day.repertoires)).toEqual(day);
      }),
      { numRuns: 50 },
    );
  });

  it('carries the repertoires and a focus apart: the page has them', () => {
    const [day] = fc.sample(anyDay, { numRuns: 1, seed: 7 });
    if (day === undefined) throw new Error('a day');
    const plain = dayToPlain({
      ...day,
      focus: { repertoireId: 'r1', variationId: 'c1' },
    });
    expect(plain).not.toHaveProperty('repertoires');
    expect(plain).not.toHaveProperty('focus');
    expect(dayFromPlain(plain, day.repertoires)).toEqual(day);
  });

  it('reads plain data without a priority as a day without games (R-315)', () => {
    const [day] = fc.sample(anyDay, { numRuns: 1, seed: 7 });
    if (day === undefined) throw new Error('a day');
    const plain: Record<string, unknown> = { ...dayToPlain(day) };
    delete plain['priority'];
    expect(dayFromPlain(plain, REPERTOIRES).priority).toEqual({
      mistakes: new Map(),
      frequency: new Map(),
    });
  });

  it('refuses plain data that is not a day', () => {
    const [day] = fc.sample(anyDay, { numRuns: 1, seed: 7 });
    if (day === undefined) throw new Error('a day');
    const plain = dayToPlain(day);
    const broken = {
      ...plain,
      allowance: { ...plain.allowance, variationsPerDay: -1 },
    };
    expect(() => dayFromPlain(broken, REPERTOIRES)).toThrow();
  });
});
