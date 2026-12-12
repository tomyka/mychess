/**
 * The order of the repertoire cards on My repertoires and Today (R-242,
 * R-247; #412): the repertoires Today lists, in Today's order (todayRows:
 * R-207, then R-145), then the account's teaching material (R-230), which
 * Today does not list, by name (R-160).
 */
import type { TodayRow } from '@mychess/chess';
import { byNameAndId, type NameAndId } from './name-order';

/** One repertoire in card order, with its Today row; null for teaching material. */
export interface CardInOrder<R> {
  readonly repertoire: R;
  readonly training: TodayRow | null;
}

/**
 * Whether Today lists `card` (R-221): a repertoire the account trains has
 * a Today row; teaching material has none, and is not on Today (R-230).
 */
export const trainsToday = (card: { readonly training: unknown }): boolean =>
  card.training !== null;

/**
 * Every repertoire of `repertoires` in card order. `rows` are Today's rows
 * of the same read: a repertoire a row names is trained, in the rows'
 * order; one no row names is teaching material (R-230 keeps it off Today),
 * last, by name. A row naming no repertoire is a programmer error: the
 * caller read the rows from another read than the repertoires.
 */
export function repertoireCardOrder<R extends NameAndId>(
  repertoires: readonly R[],
  rows: readonly TodayRow[],
): CardInOrder<R>[] {
  const byId = new Map(repertoires.map((one) => [one.id, one]));
  const trained = rows.map((row): CardInOrder<R> => {
    const repertoire = byId.get(row.repertoireId);
    if (repertoire === undefined)
      throw new Error('repertoireCardOrder: a row names no repertoire');
    return { repertoire, training: row };
  });
  const listed = new Set(rows.map((row) => row.repertoireId));
  const teaching = repertoires
    .filter((one) => !listed.has(one.id))
    .toSorted(byNameAndId)
    .map((repertoire): CardInOrder<R> => ({ repertoire, training: null }));
  return [...trained, ...teaching];
}
