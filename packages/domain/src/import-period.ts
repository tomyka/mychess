/**
 * How far back an account import reaches (R-296): the last twelve months.
 * The one owner of the rule: the Lichess import (#435) and the Chess.com
 * import (#436) ask for no game older than this.
 */
export const IMPORT_PERIOD_MONTHS = 12;

/** The first press takes the last games, later ones the games since (R-284). */
const FIRST_IMPORT = 200;
const LATER_IMPORT = 1000;

/** What one press fetches: `since` in epoch milliseconds, `max` games. */
export interface AccountImportWindow {
  readonly since: number;
  readonly max: number;
}

/**
 * What one press of an account import fetches (R-284, R-296, R-314),
 * Lichess and Chess.com alike: never a game older than twelve months before
 * `now`. The first time (no cursor) the last 200 games since then; later up
 * to 1000 games after the cursor (the time of the newest game fetched), or
 * since then when the cursor is older.
 */
export function accountImportWindow(
  cursor: Date | null,
  now: Date,
): AccountImportWindow {
  const floor = importSince(now).getTime();
  return cursor === null
    ? { since: floor, max: FIRST_IMPORT }
    : { since: Math.max(cursor.getTime() + 1, floor), max: LATER_IMPORT };
}

/**
 * The oldest instant an account import takes games from at `now`: the same
 * day and time `IMPORT_PERIOD_MONTHS` calendar months earlier, in UTC, held
 * to the last day of a shorter month (29 February a year on is 28 February).
 */
export function importSince(now: Date): Date {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() - IMPORT_PERIOD_MONTHS;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(now.getUTCDate(), lastDay),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
      now.getUTCMilliseconds(),
    ),
  );
}
