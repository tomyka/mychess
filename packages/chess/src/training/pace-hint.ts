/**
 * Moving up or down a pace (R-307): after a week of easy or hard days Today
 * suggests the next pace. Only a suggestion: the player accepts it or sets
 * it aside, and nothing changes the numbers by itself (R-301). The week is
 * the seven days before today, read from the player's own answers.
 */
import type { PaceChoice, PaceId, PaceSettings } from './pace';
import { DAY_MS } from './schedule';

/** What the player answered on one day: all answers, and the right ones. */
export interface WeekDay {
  readonly answers: number;
  readonly passes: number;
}

/** The days the week covers: the seven before today. */
export const PACE_WEEK_DAYS = 7;

/**
 * The results that answer a Review: a pass is right, a lapse or a hint is
 * not. Other results (a learn pass, "I know this") are not answers.
 */
export const PACE_ANSWER_KINDS = ['pass', 'lapse', 'hint'] as const;

/** One answer of the player's, `daysAgo` calendar days before today. */
export interface PaceAnswer {
  readonly kind: (typeof PACE_ANSWER_KINDS)[number];
  readonly daysAgo: number;
}

/**
 * The week's days, oldest first, from the player's answers: one 1 to 7
 * days ago counts on its day, today's and older ones do not.
 */
export function weekDays(answers: Iterable<PaceAnswer>): WeekDay[] {
  const days = Array.from({ length: PACE_WEEK_DAYS }, () => ({
    answers: 0,
    passes: 0,
  }));
  for (const { kind, daysAgo } of answers) {
    const day = days[PACE_WEEK_DAYS - daysAgo];
    if (day === undefined) continue;
    day.answers += 1;
    if (kind === 'pass') day.passes += 1;
  }
  return days;
}

/**
 * Whether a settings change starts a new week for the suggestion (R-307):
 * any of the four numbers a pace sets changed. The arrows do not count.
 */
export const restartsPaceWeek = (
  before: PaceSettings,
  after: PaceSettings,
): boolean =>
  before.reviewBudget !== after.reviewBudget ||
  before.breakEvery !== after.breakEvery ||
  before.learningHold !== after.learningHold ||
  before.variationsPerDay !== after.variationsPerDay;

/** Why a pace is suggested. */
type PaceHintReason = 'easy' | 'accuracy' | 'backlog';

export interface PaceHint {
  readonly direction: 'up' | 'down';
  readonly to: PaceId;
  readonly reason: PaceHintReason;
}

/** The days of the week that must fill the budget for an easy week. */
const EASY_DAYS = 5;

/** The week's share of right answers from which it was easy. */
const EASY_ACCURACY = 0.9;

/** The week's share of right answers below which it was hard. */
const HARD_ACCURACY = 0.7;

/** The fewest answers in the week for its accuracy to count. */
const HARD_MIN_ANSWERS = 30;

/** Days to clear the waiting Reviews from which the backlog is too large. */
const BACKLOG_DAYS = 14;

/** The days of the week the player trained, for the backlog to count. */
const BACKLOG_MIN_DAYS = 3;

/** The days a suggestion waits after the player dealt with one or changed their numbers. */
const QUIET_DAYS = 7;

/**
 * Whether the next suggestion still waits: the player accepted or set aside
 * one, or changed their numbers, less than a week ago (R-307).
 */
export function hintQuiet(hintAt: Date | null, now: Date): boolean {
  return (
    hintAt !== null && now.getTime() - hintAt.getTime() < QUIET_DAYS * DAY_MS
  );
}

/** One pace up, to Intensive at most: Full is chosen, never suggested. */
const UP: Readonly<Partial<Record<PaceId, PaceId>>> = {
  gentle: 'steady',
  steady: 'intensive',
};

/** One pace down, to Gentle at most. */
const DOWN: Readonly<Partial<Record<PaceId, PaceId>>> = {
  full: 'intensive',
  intensive: 'steady',
  steady: 'gentle',
};

/** The week's answers and its right answers. */
function totals(week: readonly WeekDay[]): { answers: number; passes: number } {
  return {
    answers: week.reduce((sum, day) => sum + day.answers, 0),
    passes: week.reduce((sum, day) => sum + day.passes, 0),
  };
}

interface Week {
  readonly pace: PaceChoice;
  readonly days: readonly WeekDay[];
  /** The daily review budget (R-300). */
  readonly budget: number;
  /** Days to clear the Reviews now waiting (R-300). */
  readonly catchUpDays: number;
}

/** Why the week was hard, or null: poor accuracy, or a backlog too large. */
function hardReason(week: Week): PaceHintReason | null {
  const { answers, passes } = totals(week.days);
  if (answers >= HARD_MIN_ANSWERS && passes / answers < HARD_ACCURACY) {
    return 'accuracy';
  }
  const trained = week.days.filter((day) => day.answers > 0).length;
  return week.catchUpDays >= BACKLOG_DAYS && trained >= BACKLOG_MIN_DAYS
    ? 'backlog'
    : null;
}

/** Whether the week was easy: the budget filled on most days, nearly all right. */
function easyWeek(week: Week): boolean {
  const { answers, passes } = totals(week.days);
  const filled = week.days.filter((day) => day.answers >= week.budget).length;
  return filled >= EASY_DAYS && passes / answers >= EASY_ACCURACY;
}

/**
 * The hint for a week, or null: a pace is suggested down when the week's
 * accuracy was under 70% over at least 30 answers, or when the waiting
 * Reviews take 14 days or more to clear and the player trained on 3 days
 * or more; up when the daily budget was filled on 5 days or more and the
 * week's accuracy was 90% or more. A hard week is checked first. A custom
 * pace gets none: its numbers are the player's own.
 */
export function paceHint(week: Week): PaceHint | null {
  if (week.pace === 'custom') return null;
  const down = DOWN[week.pace];
  const reason = down === undefined ? null : hardReason(week);
  if (down !== undefined && reason !== null) {
    return { direction: 'down', to: down, reason };
  }
  const up = UP[week.pace];
  return up !== undefined && easyWeek(week)
    ? { direction: 'up', to: up, reason: 'easy' }
    : null;
}
