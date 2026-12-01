/**
 * The Allowance (R-269): how many chapters a player may still start
 * learning today in one repertoire. Its daily limit is its own number from
 * Settings, else the player's default; the chapters it started today count
 * against it alone, and it never goes below zero. Continuing the chapter
 * in progress starts nothing. The one place these rules live; the training
 * day holds one `Allowance` and reads it here.
 */

/** R-269: the range of a chapters-a-day setting, default and own alike. */
export const CHAPTERS_PER_DAY = { min: 0, max: 5 } as const;

/** R-269: the player's default chapters a day. */
export const DEFAULT_CHAPTERS_PER_DAY = 1;

/** The pre-R-269 new-moves-a-day range: only the settings columns Task 6 drops still read it. */
export const NEW_PER_DAY = { min: 0, max: 50 } as const;

/** The pre-R-269 default new moves a day: only the settings columns Task 6 drops still read it. */
export const DEFAULT_NEW_PER_DAY = 10;

/** One day's Allowance across the player's repertoires, as plain data. */
export interface Allowance {
  /** The player's default chapters a day, already parsed. */
  readonly chaptersPerDay: number;
  /** The repertoires' own chapters a day, by repertoire id. */
  readonly ownChaptersPerDay: ReadonlyMap<string, number>;
  /** Chapters started today, by repertoire. */
  readonly startedToday: ReadonlyMap<string, number>;
}

type Counts = Iterable<readonly [string, number]>;

/** An Allowance from its parts; a repertoire left out has no own number, or started none. */
export const allowanceOf = (parts: {
  readonly chaptersPerDay: number;
  readonly own?: Counts;
  readonly started?: Counts;
}): Allowance => ({
  chaptersPerDay: parts.chaptersPerDay,
  ownChaptersPerDay: new Map(parts.own),
  startedToday: new Map(parts.started),
});

/** `repertoireId`'s chapters a day: its own number, else the default. */
export const dailyLimit = (
  allowance: Allowance,
  repertoireId: string,
): number =>
  allowance.ownChaptersPerDay.get(repertoireId) ?? allowance.chaptersPerDay;

/** The chapters `repertoireId` started today. */
export const startedTodayIn = (
  allowance: Allowance,
  repertoireId: string,
): number => allowance.startedToday.get(repertoireId) ?? 0;

/** Chapters still allowed to start today in `repertoireId`, never below zero. */
export const allowanceLeft = (
  allowance: Allowance,
  repertoireId: string,
): number =>
  Math.max(
    0,
    dailyLimit(allowance, repertoireId) -
      startedTodayIn(allowance, repertoireId),
  );

/** `allowance` with one more chapter started today in `repertoireId`. */
export function withStarted(
  allowance: Allowance,
  repertoireId: string,
): Allowance {
  const startedToday = new Map(allowance.startedToday);
  startedToday.set(repertoireId, startedTodayIn(allowance, repertoireId) + 1);
  return { ...allowance, startedToday };
}
