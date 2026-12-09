import { describe, expect, it } from 'vitest';
import {
  budgetLeft,
  catchUpDays,
  forecast,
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
