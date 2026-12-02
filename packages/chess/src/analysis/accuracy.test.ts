import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gameAccuracy } from './accuracy';
import type { Score } from './score';
import { otherSide, type Side } from '../side';

const INITIAL: Score = { kind: 'cp', cp: 15 }; // lila evals.legacyInitial
const cps = (values: readonly number[]): Score[] => [
  INITIAL,
  ...values.map((cp): Score => ({ kind: 'cp', cp })),
];
const repeat = (times: number, values: readonly number[]): number[] =>
  Array.from({ length: times }, () => values).flat();

/** `gameAccuracy` with the sides alternating from `start`. */
function accuracyOf(start: Side, scores: readonly Score[]) {
  const other = otherSide(start);
  const movers = scores.slice(1).map((_, i) => (i % 2 === 0 ? start : other));
  return gameAccuracy(movers, scores);
}

function close(actual: number, expected: number, delta: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(delta);
}

type Case = readonly [
  string,
  number[],
  readonly [number, number],
  readonly [number, number],
];

describe('gameAccuracy (lila AccuracyPercentTest, White starts)', () => {
  it('is none for an empty game and for a single move', () => {
    expect(accuracyOf('white', cps([]))).toBeNull();
    expect(accuracyOf('white', cps([15]))).toBeNull();
  });
  const cases: readonly Case[] = [
    ['two good moves', [15, 15], [100, 1], [100, 1]],
    ['white blunders on the first move', [-900, -900], [10, 5], [100, 1]],
    ['black blunders on the first move', [15, 900], [100, 1], [10, 5]],
    ['both blunder on the first move', [-900, 0], [10, 5], [10, 5]],
    ['20 perfect moves', repeat(20, [15]), [100, 1], [100, 1]],
    [
      '20 perfect moves and a white blunder',
      [...repeat(20, [15]), -900],
      [50, 5],
      [100, 1],
    ],
    [
      '21 perfect moves and a black blunder',
      [...repeat(21, [15]), 900],
      [100, 1],
      [50, 5],
    ],
    ['5 average moves each', repeat(5, [-50, 15]), [76, 8], [76, 8]],
    ['50 average moves each', repeat(50, [-50, 15]), [76, 8], [76, 8]],
    ['50 mediocre moves each', repeat(50, [-135, 15]), [54, 8], [54, 8]],
    ['50 terrible moves each', repeat(50, [-435, 15]), [20, 8], [20, 8]],
  ];
  it.each(cases)('%s', (_name, values, [white, wDelta], [black, bDelta]) => {
    const accuracy = accuracyOf('white', cps(values));
    expect(accuracy).not.toBeNull();
    close(accuracy?.white ?? -1, white, wDelta);
    close(accuracy?.black ?? -1, black, bDelta);
  });
});

describe('gameAccuracy (lila AccuracyPercentTest, Black starts)', () => {
  it('is none for an empty game and for a single move', () => {
    expect(accuracyOf('black', cps([]))).toBeNull();
    expect(accuracyOf('black', cps([15]))).toBeNull();
  });
  const cases: readonly Case[] = [
    ['two good moves', [15, 15], [100, 1], [100, 1]],
    ['black blunders on the first move', [900, 900], [100, 1], [10, 5]],
    ['white blunders on the first move', [15, -900], [10, 5], [100, 1]],
    ['both blunder on the first move', [900, 0], [10, 5], [10, 5]],
  ];
  it.each(cases)('%s', (_name, values, [white, wDelta], [black, bDelta]) => {
    const accuracy = accuracyOf('black', cps(values));
    expect(accuracy).not.toBeNull();
    close(accuracy?.white ?? -1, white, wDelta);
    close(accuracy?.black ?? -1, black, bDelta);
  });
});

describe('gameAccuracy, properties', () => {
  it('stays within 0 and 100', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -2000, max: 2000 }), {
          minLength: 2,
          maxLength: 120,
        }),
        (values) => {
          const accuracy = accuracyOf('white', cps(values));
          expect(accuracy).not.toBeNull();
          for (const value of [accuracy?.white ?? -1, accuracy?.black ?? -1]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);
          }
        },
      ),
    );
  });
  it('is 100 for both sides when no move loses anything', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 80 }), (moves) => {
        const accuracy = accuracyOf('white', cps(repeat(moves, [15])));
        expect(accuracy?.white).toBeCloseTo(100, 9);
        expect(accuracy?.black).toBeCloseTo(100, 9);
      }),
    );
  });
});
