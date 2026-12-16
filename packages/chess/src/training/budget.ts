/**
 * The daily review budget (R-300) and what it implies: what was reviewed
 * today, how long a backlog takes to clear, the 7-day forecast and the
 * learning hold (R-302).
 */
import { DAY_MS, type ReviewState } from './schedule';

/** The start of the day containing `now`, in the player's time zone offset. */
export interface DayBounds {
  readonly start: Date;
  readonly end: Date;
}

/**
 * How many distinct moves were reviewed in `day`: those graded at least
 * once since they were learned whose last review falls in `[start, end)`,
 * each once (R-300).
 */
export function reviewedToday(
  reviews: Iterable<ReviewState>,
  day: DayBounds,
): number {
  const keys = new Set<string>();
  for (const r of reviews) {
    const last = r.fsrs.last_review;
    // A learn pass sets the first schedule (reps 1): not a Review (R-300).
    if (last === undefined || r.fsrs.reps < 2) continue;
    const at = last.getTime();
    if (at >= day.start.getTime() && at < day.end.getTime()) keys.add(r.key);
  }
  return keys.size;
}

/** Reviews left in today's budget, never below none. */
export const budgetLeft = (budget: number, reviewed: number): number =>
  Math.max(0, budget - reviewed);

/**
 * The days a `waiting` backlog takes to clear at `budget` Reviews a day, at
 * least 1 when anything waits and 0 when nothing does.
 */
export const catchUpDays = (waiting: number, budget: number): number =>
  waiting <= 0 ? 0 : Math.ceil(waiting / Math.max(1, budget));

/**
 * Whether starting a new variation is held back (R-302): more than `hold`
 * Reviews wait. Null is off. It never stops continuing the variation in
 * progress.
 */
export const learningHeld = (waiting: number, hold: number | null): boolean =>
  hold !== null && waiting > hold;

/**
 * The Reviews that will be asked on each of the next `days` days from
 * `now`, at `budget` a day, with the backlog carried forward: each day
 * does the Reviews due by its end, up to the budget, and the rest wait.
 * Moves graded in the future are not predicted, so this is the load the
 * present schedule holds.
 */
export function forecast(
  reviews: Iterable<ReviewState>,
  budget: number,
  day: DayBounds,
  days: number,
): number[] {
  const dues = [...reviews].map((r) => r.fsrs.due.getTime());
  const out: number[] = [];
  let carried = 0;
  let counted = 0;
  for (let i = 0; i < days; i += 1) {
    const end = day.end.getTime() + i * DAY_MS;
    const total = dues.filter((d) => d < end).length;
    const waiting = total - counted + carried;
    const done = Math.min(waiting, budget);
    out.push(done);
    carried = waiting - done;
    counted = total;
  }
  return out;
}

/** Today's Review budget: what is left of it today, and the whole of it a day. */
export interface AheadBudget {
  readonly left: number;
  readonly daily: number;
}

/** The days a forecast covers (R-303, R-311): Today's is today and the next six; the done screen's the seven days after today. */
export const FORECAST_DAYS = 7;

/**
 * The Reviews of `today` and the `days - 1` days after it (Today's
 * forecast, R-303, R-311): today at the budget it has left, the days after
 * at the whole daily budget, with what today leaves carried over. The
 * moves today asks are the earliest due, so they leave the count before
 * the days after are forecast. A day after today is 24 hours, as in
 * `forecast`.
 */
export function forecastAhead(
  reviews: Iterable<ReviewState>,
  budget: AheadBudget,
  today: DayBounds,
  days: number,
): number[] {
  if (days <= 0) return [];
  const all = [...reviews];
  const [asked = 0] = forecast(all, budget.left, today, 1);
  const rest = all
    .sort((a, b) => a.fsrs.due.getTime() - b.fsrs.due.getTime())
    .slice(asked);
  const tomorrow = {
    start: today.end,
    end: new Date(today.end.getTime() + DAY_MS),
  };
  return [asked, ...forecast(rest, budget.daily, tomorrow, days - 1)];
}
