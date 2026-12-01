import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allowanceLeft,
  allowanceOf,
  VARIATIONS_PER_DAY,
  dailyLimit,
  DEFAULT_VARIATIONS_PER_DAY,
  startedTodayIn,
  withStarted,
} from './allowance';

describe('the variations-a-day setting (R-269)', () => {
  it('defaults to one variation a day, 0 to 5', () => {
    expect(DEFAULT_VARIATIONS_PER_DAY).toBe(1);
    expect(VARIATIONS_PER_DAY).toEqual({ min: 0, max: 5 });
  });
});

describe('Allowance (R-269)', () => {
  const a = allowanceOf({
    variationsPerDay: 1,
    own: [
      ['b', 3],
      ['z', 0],
    ],
    started: [['a', 1]],
  });

  it('takes a repertoire own number over the default, 0 included', () => {
    expect(dailyLimit(a, 'a')).toBe(1);
    expect(dailyLimit(a, 'b')).toBe(3);
    expect(dailyLimit(a, 'z')).toBe(0);
  });

  it('counts variations started today and never goes below zero', () => {
    expect(startedTodayIn(a, 'a')).toBe(1);
    expect(startedTodayIn(a, 'b')).toBe(0);
    expect(allowanceLeft(a, 'a')).toBe(0);
    expect(allowanceLeft(a, 'b')).toBe(3);
    expect(allowanceLeft(withStarted(a, 'a'), 'a')).toBe(0);
    expect(allowanceLeft(withStarted(a, 'b'), 'b')).toBe(2);
  });

  it('counts a start against its repertoire only, leaving the original as it was', () => {
    const next = withStarted(a, 'b');
    expect(next.startedToday).toEqual(
      new Map([
        ['a', 1],
        ['b', 1],
      ]),
    );
    expect(a.startedToday).toEqual(new Map([['a', 1]]));
    expect(next.ownVariationsPerDay).toBe(a.ownVariationsPerDay);
    expect(next.variationsPerDay).toBe(1);
  });

  it('is empty of own numbers and starts when given none', () => {
    const plain = allowanceOf({ variationsPerDay: 2 });
    expect(plain.ownVariationsPerDay).toEqual(new Map());
    expect(plain.startedToday).toEqual(new Map());
    expect(allowanceLeft(plain, 'a')).toBe(2);
  });

  it('is the limit less the starts, floored at zero, for any counts', () => {
    fc.assert(
      fc.property(
        fc.nat(5),
        fc.option(fc.nat(5)),
        fc.nat(8),
        (variationsPerDay, own, started) => {
          const allowance = allowanceOf({
            variationsPerDay,
            own: own === null ? [] : [['r', own]],
            started: [['r', started]],
          });
          const limit = own ?? variationsPerDay;
          expect(allowanceLeft(allowance, 'r')).toBe(
            Math.max(0, limit - started),
          );
        },
      ),
    );
  });
});
