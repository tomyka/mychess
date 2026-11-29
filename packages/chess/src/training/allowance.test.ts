import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allowanceOf,
  dailyLimit,
  DEFAULT_NEW_PER_DAY,
  allowanceLeft,
  NEW_PER_DAY,
  taughtTodayIn,
  withTaught,
} from './allowance';

describe('the new-moves-a-day setting (R-62, R-146)', () => {
  it('ranges from 0 to 50, and defaults to 10', () => {
    expect(NEW_PER_DAY).toEqual({ min: 0, max: 50 });
    expect(DEFAULT_NEW_PER_DAY).toBe(10);
  });
});

describe('a repertoire’s daily limit (R-238)', () => {
  it('is the player’s default when the repertoire has no number of its own', () => {
    const a = allowanceOf({ newPerDay: 7 });
    expect(dailyLimit(a, 'a')).toBe(7);
  });

  it('is the repertoire’s own number, 0 included', () => {
    const a = allowanceOf({
      newPerDay: 10,
      own: [
        ['a', 3],
        ['b', 0],
      ],
    });
    expect(dailyLimit(a, 'a')).toBe(3);
    expect(dailyLimit(a, 'b')).toBe(0);
    expect(dailyLimit(a, 'c')).toBe(10);
  });
});

describe('the allowance left in a repertoire (R-62, R-146, R-238)', () => {
  it('is the daily limit when nothing was taught today', () => {
    expect(allowanceLeft(allowanceOf({ newPerDay: 10 }), 'a')).toBe(10);
    expect(taughtTodayIn(allowanceOf({ newPerDay: 10 }), 'a')).toBe(0);
  });

  it('subtracts the moves the repertoire taught today, from its own number too', () => {
    const a = allowanceOf({
      newPerDay: 10,
      own: [['a', 5]],
      taught: [
        ['a', 2],
        ['b', 3],
      ],
    });
    expect(allowanceLeft(a, 'a')).toBe(3);
    expect(allowanceLeft(a, 'b')).toBe(7);
    expect(taughtTodayIn(a, 'b')).toBe(3);
  });

  it('never goes below zero', () => {
    expect(
      allowanceLeft(allowanceOf({ newPerDay: 10, taught: [['a', 14]] }), 'a'),
    ).toBe(0);
    expect(allowanceLeft(allowanceOf({ newPerDay: 0 }), 'a')).toBe(0);
  });

  it('is the daily limit less the taught moves, floored at zero', () => {
    fc.assert(
      fc.property(
        fc.nat(50),
        fc.option(fc.nat(50)),
        fc.nat(80),
        (newPerDay, own, taught) => {
          const a = allowanceOf({
            newPerDay,
            own: own === null ? [] : [['x', own]],
            taught: [['x', taught]],
          });
          expect(allowanceLeft(a, 'x')).toBe(
            Math.max(0, (own ?? newPerDay) - taught),
          );
        },
      ),
    );
  });
});

describe('a move taught in a repertoire (R-238)', () => {
  it('counts against that repertoire alone', () => {
    const before = allowanceOf({ newPerDay: 10, taught: [['a', 1]] });
    const after = withTaught(before, 'b');
    expect(allowanceLeft(after, 'b')).toBe(9);
    expect(allowanceLeft(after, 'a')).toBe(9);
    expect(taughtTodayIn(after, 'b')).toBe(1);
  });

  it('leaves the value it was given unchanged', () => {
    const before = allowanceOf({ newPerDay: 10 });
    const after = withTaught(before, 'a');
    expect(allowanceLeft(before, 'a')).toBe(10);
    expect(after.newPerDay).toBe(10);
    expect(after.ownNewPerDay).toBe(before.ownNewPerDay);
  });

  it('takes one from the allowance left per move until it is used', () => {
    fc.assert(
      fc.property(fc.nat(20), fc.nat(30), (limit, moves) => {
        let a = allowanceOf({ newPerDay: limit });
        for (let i = 0; i < moves; i++) a = withTaught(a, 'a');
        expect(taughtTodayIn(a, 'a')).toBe(moves);
        expect(allowanceLeft(a, 'a')).toBe(Math.max(0, limit - moves));
      }),
    );
  });
});

describe('allowanceOf', () => {
  it('copies its parts, so later changes to them do not leak in', () => {
    const own = new Map([['a', 4]]);
    const a = allowanceOf({ newPerDay: 10, own });
    own.set('a', 1);
    expect(dailyLimit(a, 'a')).toBe(4);
  });
});
