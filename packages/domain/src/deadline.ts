/**
 * Deadlines (R-16, R-51, R-132, R-203): a Vilnius day, `YYYY-MM-DD`, or
 * null for none. One home for when one has passed and how they order
 * (#456).
 */
import { vilniusDay } from './calendar';

/**
 * Whether `deadline` has passed at `now`: the Vilnius day is after it
 * (overdue from the day after, R-51). No deadline never passes.
 */
export function deadlinePassed(deadline: string | null, now: Date): boolean {
  return deadline !== null && vilniusDay(now) > deadline;
}

/** Soonest deadline first; no deadline after every dated one. */
export function byDeadline(a: string | null, b: string | null): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return a.localeCompare(b);
}

/**
 * What every status line shows of a live assignment (#401): its effective
 * deadline and its status on it. A fork has none of its own (R-155).
 */
export interface LiveStatus {
  readonly deadline: string | null;
  readonly overdue: boolean;
  readonly paused: boolean;
  readonly done: boolean;
}
