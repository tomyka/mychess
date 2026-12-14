/**
 * When a game ended, as its PGN tags tell (R-315: a real-game mistake is
 * reviewed at the game's end). Chess.com writes the end (EndDate, EndTime);
 * Lichess only the start (UTCDate, UTCTime), the nearest it gives. Both
 * write UTC.
 */

/** A game's PGN tags, by name. */
type Headers = Readonly<Record<string, string>>;

const DATE = /^(\d{4})\.(\d{2})\.(\d{2})$/;
const TIME = /^(\d{2}):(\d{2}):(\d{2})$/;

/** The UTC instant of a PGN date and time tag, or null when either is not one. */
function instant(
  date: string | undefined,
  time: string | undefined,
): Date | null {
  const d = date?.trim() ?? '';
  const t = time?.trim() ?? '';
  if (!DATE.test(d) || !TIME.test(t)) return null;
  const iso = `${d.replaceAll('.', '-')}T${t}.000Z`;
  const at = new Date(iso);
  // A day the month does not have rolls over: it is not that date.
  return Number.isNaN(at.getTime()) || at.toISOString() !== iso ? null : at;
}

/**
 * When the game ended by its tags: EndDate and EndTime, else UTCDate and
 * UTCTime; null when neither pair is whole and valid.
 */
export const pgnGameTime = (headers: Headers): Date | null =>
  instant(headers['EndDate'], headers['EndTime']) ??
  instant(headers['UTCDate'], headers['UTCTime']);
