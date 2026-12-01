/**
 * The Allowance (R-269): how many variations a player may still start
 * learning today in one repertoire. Its daily limit is its own number from
 * Settings, else the player's default; the variations it started today count
 * against it alone, and it never goes below zero. Continuing the variation
 * in progress starts nothing. The one place these rules live; the training
 * day holds one `Allowance` and reads it here.
 */

/** R-269: the range of a variations-a-day setting, default and own alike. */
export const VARIATIONS_PER_DAY = { min: 0, max: 5 } as const;

/** R-269: the player's default variations a day. */
export const DEFAULT_VARIATIONS_PER_DAY = 1;

/** One day's Allowance across the player's repertoires, as plain data. */
export interface Allowance {
  /** The player's default variations a day, already parsed. */
  readonly variationsPerDay: number;
  /** The repertoires' own variations a day, by repertoire id. */
  readonly ownVariationsPerDay: ReadonlyMap<string, number>;
  /** Variations started today, by repertoire. */
  readonly startedToday: ReadonlyMap<string, number>;
}

type Counts = Iterable<readonly [string, number]>;

/** An Allowance from its parts; a repertoire left out has no own number, or started none. */
export const allowanceOf = (parts: {
  readonly variationsPerDay: number;
  readonly own?: Counts;
  readonly started?: Counts;
}): Allowance => ({
  variationsPerDay: parts.variationsPerDay,
  ownVariationsPerDay: new Map(parts.own),
  startedToday: new Map(parts.started),
});

/** `repertoireId`'s variations a day: its own number, else the default. */
export const dailyLimit = (
  allowance: Allowance,
  repertoireId: string,
): number =>
  allowance.ownVariationsPerDay.get(repertoireId) ?? allowance.variationsPerDay;

/** The variations `repertoireId` started today. */
export const startedTodayIn = (
  allowance: Allowance,
  repertoireId: string,
): number => allowance.startedToday.get(repertoireId) ?? 0;

/** Variations still allowed to start today in `repertoireId`, never below zero. */
export const allowanceLeft = (
  allowance: Allowance,
  repertoireId: string,
): number =>
  Math.max(
    0,
    dailyLimit(allowance, repertoireId) -
      startedTodayIn(allowance, repertoireId),
  );

/** `allowance` with one more variation started today in `repertoireId`. */
export function withStarted(
  allowance: Allowance,
  repertoireId: string,
): Allowance {
  const startedToday = new Map(allowance.startedToday);
  startedToday.set(repertoireId, startedTodayIn(allowance, repertoireId) + 1);
  return { ...allowance, startedToday };
}
