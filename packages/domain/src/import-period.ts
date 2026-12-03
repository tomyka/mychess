/**
 * How far back an account import reaches (R-296): the last twelve months.
 * The one owner of the rule: the Lichess import (#435) asks for no game
 * older than this, and the Chess.com import (#436) will too.
 */
export const IMPORT_PERIOD_MONTHS = 12;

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
