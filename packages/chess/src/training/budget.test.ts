import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  budgetLeft,
  catchUpDays,
  forecast,
  forecastAhead,
  learningHeld,
  reviewedToday,
} from './budget';
import { DAY_MS, startReview, type ReviewState } from './schedule';

const start = new Date('2026-12-09T00:00:00Z');
const day = { start, end: new Date(start.getTime() + DAY_MS) };
const at = (hours: number) => new Date(start.getTime() + hours * 3_600_000);

/** A Review last reviewed at `last`, due at `due`. */
const review = (
  key: string,
  last: Date | undefined,
  due: Date,
): ReviewState => {
  const base = startReview(key, start);
  const card = { ...base.fsrs, due, reps: 2 };
  if (last === undefined) delete card.last_review;
  else card.last_review = last;
  return { ...base, fsrs: card };
};

describe('reviewedToday (R-300)', () => {
  it('counts the moves last reviewed within the day, each once', () => {
    const reviews = [
      review('a', at(1), at(30)),
      review('b', at(23), at(30)),
      review('c', at(-1), at(30)),
      review('d', at(24), at(30)),
      review('e', undefined, at(30)),
      review('a', at(2), at(31)),
    ];
    expect(reviewedToday(reviews, day)).toBe(2);
  });

  it('does not count a move only learned today', () => {
    const learned = startReview('a', at(3));
    expect(reviewedToday([learned], day)).toBe(0);
  });
});

describe('budgetLeft', () => {
  it('is the budget less the reviewed, never below none', () => {
    expect(budgetLeft(20, 5)).toBe(15);
    expect(budgetLeft(20, 20)).toBe(0);
    expect(budgetLeft(20, 30)).toBe(0);
  });
});

describe('catchUpDays', () => {
  it('is whole days to clear the backlog', () => {
    expect(catchUpDays(0, 20)).toBe(0);
    expect(catchUpDays(1, 20)).toBe(1);
    expect(catchUpDays(20, 20)).toBe(1);
    expect(catchUpDays(21, 20)).toBe(2);
    expect(catchUpDays(100, 20)).toBe(5);
  });
});

describe('learningHeld (R-302)', () => {
  it('holds when more than the limit wait', () => {
    expect(learningHeld(41, 40)).toBe(true);
    expect(learningHeld(40, 40)).toBe(false);
  });

  it('is off for a null limit', () => {
    expect(learningHeld(10_000, null)).toBe(false);
  });
});

describe('forecast', () => {
  it('spreads a backlog over the days at the budget a day', () => {
    const reviews = Array.from({ length: 25 }, (_, i) =>
      review(`k${String(i)}`, at(-5), at(-1)),
    );
    expect(forecast(reviews, 10, day, 4)).toEqual([10, 10, 5, 0]);
  });

  it('places a move on the day it falls due', () => {
    const reviews = [review('a', at(-5), at(30)), review('b', at(-5), at(60))];
    expect(forecast(reviews, 10, day, 3)).toEqual([0, 1, 1]);
  });
});

/** `count` Reviews due at `hours` from the day's start. */
const dueAt = (prefix: string, count: number, hours: number): ReviewState[] =>
  Array.from({ length: count }, (_, i) =>
    review(`${prefix}${String(i)}`, at(-50), at(hours)),
  );

describe('forecastAhead (R-303, R-311)', () => {
  it('asks today what is left of its budget and carries the rest to tomorrow', () => {
    const reviews = dueAt('a', 8, -1);
    expect(forecastAhead(reviews, { left: 3, daily: 20 }, day, 7)).toEqual([
      3, 5, 0, 0, 0, 0, 0,
    ]);
  });

  it('asks today the earliest due, so the later ones stay on their day', () => {
    // Four due now, four due tomorrow; two asked today, two carried.
    const reviews = [...dueAt('late', 4, 30), ...dueAt('now', 4, -1)];
    expect(forecastAhead(reviews, { left: 2, daily: 20 }, day, 7)).toEqual([
      2, 6, 0, 0, 0, 0, 0,
    ]);
  });

  it('carries a backlog over the days after at the daily budget', () => {
    const reviews = dueAt('a', 8, -1);
    expect(forecastAhead(reviews, { left: 3, daily: 3 }, day, 4)).toEqual([
      3, 3, 2, 0,
    ]);
  });

  it('places moves due later on their day', () => {
    const reviews = dueAt('a', 8, 48 + 8);
    expect(forecastAhead(reviews, { left: 20, daily: 20 }, day, 7)).toEqual([
      0, 0, 8, 0, 0, 0, 0,
    ]);
  });

  it('counts a move due in tomorrow’s last millisecond tomorrow, at its end the day after', () => {
    const lastMs = 48 - 1 / 3_600_000;
    expect(
      forecastAhead(dueAt('a', 1, lastMs), { left: 5, daily: 5 }, day, 3),
    ).toEqual([0, 1, 0]);
    expect(
      forecastAhead(dueAt('a', 1, 48), { left: 5, daily: 5 }, day, 3),
    ).toEqual([0, 0, 1]);
  });

  it('has no days for a count of none or less', () => {
    expect(
      forecastAhead(dueAt('a', 3, -1), { left: 5, daily: 5 }, day, 0),
    ).toEqual([]);
    expect(
      forecastAhead(dueAt('a', 3, -1), { left: 5, daily: 5 }, day, -1),
    ).toEqual([]);
  });

  it('has one count a day, today within what is left, the others within the daily budget, and asks no move twice', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -48, max: 24 * 9 }), { maxLength: 40 }),
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 1, max: 9 }),
        (hours, left, daily, days) => {
          const reviews = hours.map((h, i) =>
            review(`k${String(i)}`, at(-50), at(h)),
          );
          const out = forecastAhead(reviews, { left, daily }, day, days);
          const [first = 0, ...after] = out;
          expect(out).toHaveLength(days);
          expect(first).toBeLessThanOrEqual(left);
          for (const n of after) expect(n).toBeLessThanOrEqual(daily);
          const sum = out.reduce((a, b) => a + b, 0);
          expect(sum).toBeLessThanOrEqual(reviews.length);
        },
      ),
    );
  });

  it('agrees with forecast when today has its whole budget left', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -48, max: 24 * 9 }), { maxLength: 40 }),
        fc.integer({ min: 0, max: 10 }),
        (hours, budget) => {
          const reviews = hours.map((h, i) =>
            review(`k${String(i)}`, at(-50), at(h)),
          );
          expect(
            forecastAhead(reviews, { left: budget, daily: budget }, day, 7),
          ).toEqual(forecast(reviews, budget, day, 7));
        },
      ),
    );
  });
});
