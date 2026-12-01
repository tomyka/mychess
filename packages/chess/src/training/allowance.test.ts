import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allowanceLeft,
  allowanceOf,
  CHAPTERS_PER_DAY,
  dailyLimit,
  DEFAULT_CHAPTERS_PER_DAY,
  DEFAULT_NEW_PER_DAY,
  NEW_PER_DAY,
  startedTodayIn,
  withStarted,
} from './allowance';

describe('the chapters-a-day setting (R-269)', () => {
  it('defaults to one chapter a day, 0 to 5', () => {
    expect(DEFAULT_CHAPTERS_PER_DAY).toBe(1);
    expect(CHAPTERS_PER_DAY).toEqual({ min: 0, max: 5 });
  });

  it('keeps the old new-moves range for the settings columns still reading it', () => {
    expect(NEW_PER_DAY).toEqual({ min: 0, max: 50 });
    expect(DEFAULT_NEW_PER_DAY).toBe(10);
  });
});

describe('Allowance (R-269)', () => {
  const a = allowanceOf({
    chaptersPerDay: 1,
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

  it('counts chapters started today and never goes below zero', () => {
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
    expect(next.ownChaptersPerDay).toBe(a.ownChaptersPerDay);
    expect(next.chaptersPerDay).toBe(1);
  });

  it('is empty of own numbers and starts when given none', () => {
    const plain = allowanceOf({ chaptersPerDay: 2 });
    expect(plain.ownChaptersPerDay).toEqual(new Map());
    expect(plain.startedToday).toEqual(new Map());
    expect(allowanceLeft(plain, 'a')).toBe(2);
  });

  it('is the limit less the starts, floored at zero, for any counts', () => {
    fc.assert(
      fc.property(
        fc.nat(5),
        fc.option(fc.nat(5)),
        fc.nat(8),
        (chaptersPerDay, own, started) => {
          const allowance = allowanceOf({
            chaptersPerDay,
            own: own === null ? [] : [['r', own]],
            started: [['r', started]],
          });
          const limit = own ?? chaptersPerDay;
          expect(allowanceLeft(allowance, 'r')).toBe(
            Math.max(0, limit - started),
          );
        },
      ),
    );
  });
});
