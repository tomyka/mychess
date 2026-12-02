import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENGINE_PARTS } from './game-analysis';
import { splitIntoParts } from './parts';

const sizes = (count: number, parts: number): number[] =>
  splitIntoParts(count, parts).map(({ start, end }) => end - start);

describe('splitIntoParts (R-290)', () => {
  it('splits a 41-move game into four quarters, the larger first', () => {
    expect(splitIntoParts(82, ENGINE_PARTS)).toEqual([
      { start: 0, end: 21 },
      { start: 21, end: 42 },
      { start: 42, end: 62 },
      { start: 62, end: 82 },
    ]);
  });

  it('gives one part per position when there are fewer positions than parts', () => {
    expect(splitIntoParts(3, 4)).toEqual([
      { start: 0, end: 1 },
      { start: 1, end: 2 },
      { start: 2, end: 3 },
    ]);
    expect(splitIntoParts(0, 4)).toEqual([]);
  });

  it('covers every position once, in order, in parts that differ by at most one', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 1, max: 8 }),
        (count, parts) => {
          const ranges = splitIntoParts(count, parts);
          expect(ranges).toHaveLength(Math.min(count, parts));
          let next = 0;
          for (const { start, end } of ranges) {
            expect(start).toBe(next);
            expect(end).toBeGreaterThan(start);
            next = end;
          }
          expect(next).toBe(count);
          const s = sizes(count, parts);
          expect(s).toEqual(s.toSorted((a, b) => b - a));
          expect((s[0] ?? 0) - (s.at(-1) ?? 0)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });

  it('refuses a count or a number of parts that cannot be', () => {
    expect(() => splitIntoParts(-1, 4)).toThrow(RangeError);
    expect(() => splitIntoParts(1.5, 4)).toThrow(RangeError);
    expect(() => splitIntoParts(10, 0)).toThrow(RangeError);
    expect(() => splitIntoParts(10, 2.5)).toThrow(RangeError);
  });
});
