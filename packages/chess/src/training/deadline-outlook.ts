/**
 * The deadline estimate (R-317, spec "Slice 2"): whether a player finishes
 * learning an assigned repertoire by its deadline at their pace. Only
 * learning is estimated, since reviews never end. Days to finish = the
 * variations not yet started, divided by the repertoire's variations a day
 * (its own number, else the player's default, R-269), rounded up; the
 * variation in progress counts as started. Day one is today when no
 * variation of it was started today, else tomorrow. The learning hold
 * (R-302) and other repertoires sharing the day are not modelled. Late = the
 * last learning day falls after the deadline day. At 0 a day with
 * variations left it never finishes. The raise is the smallest number of
 * variations a day up to the maximum that finishes in time, else the
 * maximum with the estimate it gives.
 */
import { dailyLimit, startedTodayIn, VARIATIONS_PER_DAY } from './allowance';
import { variationsToStart, type LearnDay } from './learn-outlook';
import { DAY_MS } from './schedule';

/** What the estimate reads; days are calendar days, `YYYY-MM-DD`, in the player's zone. */
export interface DeadlineFacts {
  /** The variations not yet started; the one in progress counts as started. */
  readonly toStart: number;
  /** A variation of the repertoire was started today: learning goes on tomorrow. */
  readonly startedToday: boolean;
  /** The repertoire's variations a day (R-269). */
  readonly perDay: number;
  /** The effective deadline (R-16, R-134). */
  readonly deadline: string;
  readonly today: string;
}

/** A raise of the repertoire's own variations a day, and the days late it leaves (0: in time). */
export interface DeadlineRaise {
  readonly perDay: number;
  readonly daysLate: number;
}

/** The estimate: in time, late by some days, or never at 0 a day; a late one names its raise. */
export type DeadlineOutlook =
  | { readonly kind: 'onTime' }
  | {
      readonly kind: 'late';
      readonly daysLate: number;
      /** Null at the maximum already: no raise is offered. */
      readonly raise: DeadlineRaise | null;
    }
  | { readonly kind: 'never'; readonly raise: DeadlineRaise };

/** The days from the epoch to `day`, `YYYY-MM-DD` read as a UTC date. */
const dayNumber = (day: string): number => Math.round(Date.parse(day) / DAY_MS);

/**
 * The days late at `perDay` (0: in time); null when it never finishes.
 * `toStart` is above 0.
 */
function daysLateAt(facts: DeadlineFacts, perDay: number): number | null {
  if (perDay <= 0) return null;
  const firstDay = facts.startedToday ? 1 : 0;
  const lastDay = firstDay + Math.ceil(facts.toStart / perDay) - 1;
  const deadline = dayNumber(facts.deadline) - dayNumber(facts.today);
  return Math.max(0, lastDay - deadline);
}

/** The smallest raise up to the maximum that is in time, else the maximum's; null at it. */
function raiseOf(facts: DeadlineFacts): DeadlineRaise | null {
  let best: DeadlineRaise | null = null;
  for (let n = facts.perDay + 1; n <= VARIATIONS_PER_DAY.max; n++) {
    best = { perDay: n, daysLate: daysLateAt(facts, n) ?? 0 };
    if (best.daysLate === 0) return best;
  }
  return best;
}

const ON_TIME: DeadlineOutlook = { kind: 'onTime' };
const MOST: DeadlineRaise = { perDay: VARIATIONS_PER_DAY.max, daysLate: 0 };

/** Whether the player finishes in time at their pace, and the raise that would (R-317). */
export function deadlineOutlook(facts: DeadlineFacts): DeadlineOutlook {
  if (facts.toStart <= 0) return ON_TIME;
  const daysLate = daysLateAt(facts, facts.perDay);
  if (daysLate === null)
    return { kind: 'never', raise: raiseOf(facts) ?? MOST };
  if (daysLate === 0) return ON_TIME;
  return { kind: 'late', daysLate, raise: raiseOf(facts) };
}

/**
 * The estimate for `repertoireId` on `day`, from its learn outlook and its
 * Allowance: the variations it has not started, whether it started one
 * today and its variations a day. `deadline` and `today` are calendar days.
 */
export const repertoireDeadline = (
  day: LearnDay,
  repertoireId: string,
  deadline: string,
  today: string,
): DeadlineOutlook =>
  deadlineOutlook({
    toStart: variationsToStart(day, repertoireId),
    startedToday: startedTodayIn(day.allowance, repertoireId) > 0,
    perDay: dailyLimit(day.allowance, repertoireId),
    deadline,
    today,
  });
