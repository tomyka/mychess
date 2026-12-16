/**
 * Today's summary (U1-M1-3, R-300 to R-303, R-311, R-315): what is due and
 * to learn before a session starts, over every repertoire the player
 * trains. Cheap enough for the shell's badge on every page: it computes no
 * rows.
 */
import {
  catchUpDays,
  FORECAST_DAYS,
  forecastAhead,
  fromGamesCount,
  learningHeld,
  nextDue,
  nextLearn,
  trainingCounts,
  type NextLearn,
  type PaceChoice,
  type TrainingCounts,
  type TrainingDay,
} from '@mychess/chess';
import { dayEnd, dayStart } from './calendar';
import {
  estimatedMinutes,
  paceOfSettings,
  type TrainingSettings,
} from './training';

/** Today's summary: what is due and to learn, before starting. */
export interface TodaySummary extends TrainingCounts {
  /**
   * Every Review due now (R-300): `due` is today's share of them, cut at
   * the Review budget left, so `waiting` is the backlog behind it.
   */
  readonly waiting: number;
  /** Whole days to clear `waiting` at the Review budget a day (R-302). */
  readonly catchUpDays: number;
  /** The pace the player's settings sit on (R-301). */
  readonly pace: PaceChoice;
  /** Starting a new variation is held back: too many Reviews wait (R-302). */
  readonly learningHeld: boolean;
  /** The estimated minutes the due moves take, rounded up. */
  readonly minutes: number;
  /** The earliest Review due after now, or null. */
  readonly nextDue: Date | null;
  /** The repertoire and variation the hero's Learn teaches (R-239, R-273), or null when none may learn. */
  readonly learn: NextLearn | null;
  /** The Reviews of today and each of the next six days (R-303, R-311). */
  readonly forecast: readonly number[];
  /** Of today's due moves, those the player's games set first (R-315). */
  readonly fromGames: number;
}

/**
 * The summary of `day` at `now` under the player's `settings`. Today's due
 * moves are cut at the Review budget left (`day.limits`); the pace reads
 * the variations a day the day's Allowance applies (R-269), so `settings`
 * need not carry them.
 */
export function todaySummary(
  day: TrainingDay,
  settings: Omit<TrainingSettings, 'variationsPerDay'>,
  now: Date,
): TodaySummary {
  const { due: waiting } = trainingCounts(day, now);
  const { reviewBudget, learningHold } = settings;
  const due = Math.min(waiting, day.limits.reviews);
  return {
    due,
    waiting,
    catchUpDays: catchUpDays(waiting, reviewBudget),
    learningHeld: learningHeld(waiting, learningHold),
    pace: paceOfSettings({
      ...settings,
      variationsPerDay: day.allowance.variationsPerDay,
    }),
    minutes: estimatedMinutes(due),
    nextDue: nextDue(day, now),
    learn: nextLearn(day),
    forecast: forecastAhead(
      day.reviews.values(),
      { left: day.limits.reviews, daily: reviewBudget },
      { start: dayStart(now), end: dayEnd(now) },
      FORECAST_DAYS,
    ),
    fromGames: fromGamesCount(day, now),
  };
}
