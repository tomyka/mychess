import { describe, expect, it } from 'vitest';
import {
  hintQuiet,
  PACE_WEEK_DAYS,
  paceHint,
  restartsPaceWeek,
  weekDays,
  type WeekDay,
} from './pace-hint';
import { PACES, type PaceChoice } from './pace';

describe('weekDays (R-307)', () => {
  it('places each answer on its day, oldest first, counting the passes apart', () => {
    expect(PACE_WEEK_DAYS).toBe(7);
    expect(
      weekDays([
        { kind: 'pass', daysAgo: 7 },
        { kind: 'lapse', daysAgo: 7 },
        { kind: 'hint', daysAgo: 3 },
        { kind: 'pass', daysAgo: 1 },
        { kind: 'pass', daysAgo: 1 },
      ]),
    ).toEqual([
      { answers: 2, passes: 1 },
      { answers: 0, passes: 0 },
      { answers: 0, passes: 0 },
      { answers: 0, passes: 0 },
      { answers: 1, passes: 0 },
      { answers: 0, passes: 0 },
      { answers: 2, passes: 2 },
    ]);
  });

  it('leaves out answers of today and of more than a week ago', () => {
    const empty = Array.from({ length: 7 }, () => ({ answers: 0, passes: 0 }));
    expect(
      weekDays([
        { kind: 'pass', daysAgo: 0 },
        { kind: 'pass', daysAgo: 8 },
        { kind: 'pass', daysAgo: -1 },
      ]),
    ).toEqual(empty);
    expect(weekDays([])).toEqual(empty);
  });
});

describe('restartsPaceWeek (R-307)', () => {
  const steady = PACES.steady;

  it('is false when the four numbers a pace sets are as they were', () => {
    expect(restartsPaceWeek(steady, { ...steady })).toBe(false);
  });

  it.each([
    ['reviewBudget', { reviewBudget: steady.reviewBudget + 1 }],
    ['breakEvery', { breakEvery: steady.breakEvery + 1 }],
    ['learningHold', { learningHold: null }],
    ['variationsPerDay', { variationsPerDay: steady.variationsPerDay + 1 }],
  ])('is true when %s changed', (_, change) => {
    expect(restartsPaceWeek(steady, { ...steady, ...change })).toBe(true);
  });
});

/** Seven days of `answers` each, `right` of them right. */
const week = (answers: number, right: number, days = 7): WeekDay[] =>
  Array.from({ length: 7 }, (_, i) =>
    i < days ? { answers, passes: right } : { answers: 0, passes: 0 },
  );

const hint = (
  pace: PaceChoice,
  days: readonly WeekDay[],
  extra: { budget?: number; catchUpDays?: number } = {},
) => paceHint({ pace, days, budget: 20, catchUpDays: 0, ...extra });

describe('paceHint, an easy week (R-307)', () => {
  it('suggests the next pace up when the budget was filled on 5 days, 90% right', () => {
    expect(hint('gentle', week(20, 19, 5))).toEqual({
      direction: 'up',
      to: 'steady',
      reason: 'easy',
    });
    expect(hint('steady', week(20, 19, 5))?.to).toBe('intensive');
  });

  it('wants 5 filled days', () => {
    expect(hint('steady', week(20, 19, 4))).toBeNull();
  });

  it('counts a day as filled at the budget, not below it', () => {
    expect(hint('steady', week(19, 19, 7))).toBeNull();
    expect(hint('steady', week(20, 20, 7))?.direction).toBe('up');
  });

  it('wants 90% right', () => {
    expect(hint('steady', week(20, 17, 7))).toBeNull();
    expect(hint('steady', week(10, 9, 7), { budget: 10 })?.direction).toBe(
      'up',
    );
  });

  it('never suggests Full, and none above Intensive', () => {
    expect(hint('intensive', week(40, 40, 7), { budget: 40 })).toBeNull();
    expect(hint('full', week(80, 80, 7), { budget: 80 })).toBeNull();
  });
});

describe('paceHint, a hard week (R-307)', () => {
  it('suggests the next pace down when under 70% were right over 30 answers', () => {
    expect(hint('steady', week(5, 3, 7))).toEqual({
      direction: 'down',
      to: 'gentle',
      reason: 'accuracy',
    });
    expect(hint('full', week(5, 3, 7))?.to).toBe('intensive');
    expect(hint('intensive', week(5, 3, 7))?.to).toBe('steady');
  });

  it('keeps 70% right as it is, and needs 30 answers', () => {
    expect(hint('steady', week(10, 7, 7))).toBeNull();
    expect(hint('steady', week(1, 0, 7))).toBeNull();
    expect(hint('steady', week(10, 6, 3))?.reason).toBe('accuracy');
  });

  it('suggests down for a backlog of 14 days, trained on 3 days', () => {
    expect(hint('steady', week(8, 8, 3), { catchUpDays: 14 })).toEqual({
      direction: 'down',
      to: 'gentle',
      reason: 'backlog',
    });
    expect(hint('steady', week(8, 8, 3), { catchUpDays: 13 })).toBeNull();
    expect(hint('steady', week(8, 8, 2), { catchUpDays: 14 })).toBeNull();
  });

  it('goes no lower than Gentle', () => {
    expect(hint('gentle', week(5, 3, 7))).toBeNull();
    expect(hint('gentle', week(8, 8, 3), { catchUpDays: 30 })).toBeNull();
  });

  it('is checked before an easy week', () => {
    // Filled the budget every day with 60% right: hard, not easy.
    expect(hint('steady', week(20, 12, 7))?.direction).toBe('down');
  });
});

describe('paceHint, no week or a custom pace', () => {
  it('suggests nothing without answers', () => {
    expect(hint('steady', week(0, 0, 0))).toBeNull();
  });

  it('suggests nothing on a custom pace', () => {
    expect(hint('custom', week(20, 20, 7))).toBeNull();
    expect(hint('custom', week(5, 3, 7))).toBeNull();
  });
});

describe('hintQuiet (R-307)', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it('waits a week after a suggestion was dealt with', () => {
    expect(hintQuiet(ago(0), now)).toBe(true);
    expect(hintQuiet(ago(6.9), now)).toBe(true);
    expect(hintQuiet(ago(7), now)).toBe(false);
    expect(hintQuiet(ago(30), now)).toBe(false);
  });

  it('does not wait when none was dealt with', () => {
    expect(hintQuiet(null, now)).toBe(false);
  });
});
