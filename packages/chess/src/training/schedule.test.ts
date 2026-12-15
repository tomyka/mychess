import fc from 'fast-check';
import {
  default_maximum_interval,
  fsrs,
  generatorParameters,
  get_fuzz_range,
  Rating,
  State,
} from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  grade,
  isDue,
  practiceLapse,
  retrievability,
  startReview,
  type Outcome,
} from './schedule';

const now = new Date('2026-10-16T08:00:00Z');
/** The same scheduler without fuzz: the interval fuzz shifts (R-316). */
const unfuzzed = fsrs(
  generatorParameters({ request_retention: 0.9, enable_fuzz: false }),
);

describe('schedule', () => {
  it('is due from its due instant on, not a millisecond before', () => {
    const review = startReview('k', now);
    const due = review.fsrs.due.getTime();
    expect(isDue(review, new Date(due))).toBe(true);
    expect(isDue(review, new Date(due + DAY_MS))).toBe(true);
    expect(isDue(review, new Date(due - 1))).toBe(false);
  });

  it('starts a review due the next day', () => {
    const review = startReview('k', now);
    expect(review.key).toBe('k');
    expect(review.fsrs.due.getTime()).toBe(now.getTime() + DAY_MS);
    expect(review.lapses).toEqual([]);
  });

  it('starts a learned move in Review state, a day scheduled, so a Lapse relearns in one step (R-319)', () => {
    const review = startReview('k', now);
    expect(review.fsrs.state).toBe(State.Review);
    expect(review.fsrs.learning_steps).toBe(0);
    expect(review.fsrs.scheduled_days).toBe(1);
    expect(review.fsrs.reps).toBe(1);
    expect(review.fsrs.stability).toBeGreaterThan(1);
    expect(review.fsrs.last_review).toEqual(now);
    const at = new Date(review.fsrs.due);
    const lapsed = grade(review, 'lapse', at);
    expect(lapsed.fsrs.state).toBe(State.Relearning);
    const repeat = grade(lapsed, 'pass', lapsed.fsrs.due);
    expect(repeat.fsrs.state).toBe(State.Review);
    expect(repeat.fsrs.due.getTime()).toBeGreaterThanOrEqual(
      lapsed.fsrs.due.getTime() + DAY_MS,
    );
  });

  it('a practice miss is the review Lapse, due at once (R-320)', () => {
    const review = startReview('k', now);
    const at = new Date(now.getTime() + 3 * DAY_MS);
    const lapsed = grade(review, 'lapse', at);
    const practised = practiceLapse(review, 'hint', at);
    expect(practised).toEqual({
      ...lapsed,
      fsrs: { ...lapsed.fsrs, due: at },
    });
    expect(isDue(practised, at)).toBe(true);
  });

  it('pushes a pass further out', () => {
    const review = startReview('k', now);
    const at = new Date(review.fsrs.due);
    const next = grade(review, 'pass', at);
    expect(next.key).toBe('k');
    expect(next.fsrs.due.getTime()).toBeGreaterThan(at.getTime() + DAY_MS);
    expect(next.lapses).toEqual([]);
  });

  it('counts a lapse and a hint the same way and records the time', () => {
    const review = startReview('k', now);
    const at = new Date(review.fsrs.due);
    const lapse = grade(review, 'lapse', at);
    const hint = grade(review, 'hint', at);
    expect(lapse.fsrs.due).toEqual(hint.fsrs.due);
    expect(lapse.lapses).toEqual([at]);
    expect(hint.lapses).toEqual([at]);
    expect(lapse.fsrs.due.getTime()).toBeLessThan(
      grade(review, 'pass', at).fsrs.due.getTime(),
    );
  });

  it('keeps earlier lapses when a later review passes', () => {
    const review = startReview('k', now);
    const first = new Date(review.fsrs.due);
    const lapsed = grade(review, 'lapse', first);
    const second = new Date(lapsed.fsrs.due);
    expect(grade(lapsed, 'pass', second).lapses).toEqual([first]);
    expect(grade(lapsed, 'hint', second).lapses).toEqual([first, second]);
  });

  it('predicts lower recall as time passes', () => {
    const review = startReview('k', now);
    const soon = retrievability(review, new Date(now.getTime() + 2 * DAY_MS));
    const late = retrievability(review, new Date(now.getTime() + 60 * DAY_MS));
    expect(soon).toBeGreaterThan(late);
    expect(soon).toBeLessThanOrEqual(1);
    expect(late).toBeGreaterThan(0);
  });

  it('schedules each pass within the fuzz range of the 90% target (R-76, R-316)', () => {
    let review = startReview('k', now);
    let last = now;
    for (let pass = 0; pass < 5; pass++) {
      const at = new Date(review.fsrs.due);
      const ideal = unfuzzed.next(review.fsrs, at, Rating.Good).card;
      review = grade(review, 'pass', at);
      const { min_ivl, max_ivl } = get_fuzz_range(
        ideal.scheduled_days,
        (at.getTime() - last.getTime()) / DAY_MS,
        default_maximum_interval,
      );
      last = at;
      expect(review.fsrs.scheduled_days).toBeGreaterThanOrEqual(min_ivl);
      expect(review.fsrs.scheduled_days).toBeLessThanOrEqual(max_ivl);
      expect(review.fsrs.due.getTime()).toBe(
        at.getTime() + review.fsrs.scheduled_days * DAY_MS,
      );
    }
  });

  it('grades the same review at the same time to the same due date (R-316)', () => {
    const passed = (start: Date) => {
      let review = startReview('k', start);
      for (let pass = 0; pass < 3; pass++) {
        review = grade(review, 'pass', new Date(review.fsrs.due));
      }
      return review.fsrs.due.getTime();
    };
    expect(passed(now)).toBe(passed(new Date(now)));
  });

  it('spreads moves learned together over different days (R-316)', () => {
    const days = new Set<number>();
    for (let move = 0; move < 20; move++) {
      let review = startReview(
        `k${String(move)}`,
        new Date(now.getTime() + move),
      );
      for (let pass = 0; pass < 3; pass++) {
        review = grade(review, 'pass', new Date(review.fsrs.due));
      }
      days.add(review.fsrs.scheduled_days);
    }
    expect(days.size).toBeGreaterThan(5);
  });

  it('does not fuzz an interval under 3 days', () => {
    const review = startReview('k', now);
    const at = new Date(review.fsrs.due);
    const lapsed = grade(review, 'lapse', at);
    const ideal = unfuzzed.next(review.fsrs, at, Rating.Again).card;
    expect(lapsed.fsrs.due).toEqual(ideal.due);
  });

  it('always schedules after the grading time', () => {
    expect(() => {
      fc.assert(
        fc.property(
          fc.array(fc.constantFrom<Outcome>('pass', 'lapse', 'hint'), {
            maxLength: 15,
          }),
          (outcomes) => {
            let review = startReview('k', now);
            for (const o of outcomes) {
              const at = new Date(review.fsrs.due);
              review = grade(review, o, at);
              if (review.fsrs.due.getTime() <= at.getTime()) return false;
            }
            return true;
          },
        ),
      );
    }).not.toThrow();
  });
});
