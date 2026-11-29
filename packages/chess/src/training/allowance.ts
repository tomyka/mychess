/**
 * The Allowance (R-62, R-146, R-238): how many new moves a player may still
 * learn today in one repertoire. Its daily limit is its own number from
 * Settings, else the player's default; the moves its learn passes taught
 * today count against it alone, and it never goes below zero. "I know this"
 * teaches nothing, so it counts against none. The one place these rules
 * live; the training day holds one `Allowance` and reads it here.
 */

/**
 * R-146, R-238: the range of a new-moves-a-day setting, the player's
 * default and each repertoire's own number alike.
 */
export const NEW_PER_DAY = { min: 0, max: 50 } as const;

/** R-62: the player's default new moves a day, before they change it. */
export const DEFAULT_NEW_PER_DAY = 10;

/** One day's Allowance across the player's repertoires, as plain data. */
export interface Allowance {
  /** The player's default new moves a day, already parsed (R-146). */
  readonly newPerDay: number;
  /** The repertoires' own new moves a day, by repertoire id (R-238). */
  readonly ownNewPerDay: ReadonlyMap<string, number>;
  /** Moves learned, not skipped, today, by the repertoire that taught them. */
  readonly taughtToday: ReadonlyMap<string, number>;
}

type Counts = Iterable<readonly [string, number]>;

/** An Allowance from its parts; a repertoire left out has no own number, or taught none. */
export const allowanceOf = (parts: {
  readonly newPerDay: number;
  readonly own?: Counts;
  readonly taught?: Counts;
}): Allowance => ({
  newPerDay: parts.newPerDay,
  ownNewPerDay: new Map(parts.own),
  taughtToday: new Map(parts.taught),
});

/** `repertoireId`'s new moves a day: its own number, else the default (R-238). */
export const dailyLimit = (
  allowance: Allowance,
  repertoireId: string,
): number => allowance.ownNewPerDay.get(repertoireId) ?? allowance.newPerDay;

/** The moves `repertoireId` taught today. */
export const taughtTodayIn = (
  allowance: Allowance,
  repertoireId: string,
): number => allowance.taughtToday.get(repertoireId) ?? 0;

/**
 * New moves still allowed today in `repertoireId`: its daily limit less the
 * moves it taught today, never below zero.
 */
export const allowanceLeft = (
  allowance: Allowance,
  repertoireId: string,
): number =>
  Math.max(
    0,
    dailyLimit(allowance, repertoireId) -
      taughtTodayIn(allowance, repertoireId),
  );

/** `allowance` with one more move taught today in `repertoireId`. */
export function withTaught(
  allowance: Allowance,
  repertoireId: string,
): Allowance {
  const taughtToday = new Map(allowance.taughtToday);
  taughtToday.set(repertoireId, taughtTodayIn(allowance, repertoireId) + 1);
  return { ...allowance, taughtToday };
}
