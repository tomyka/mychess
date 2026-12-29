import type { Side } from '@mychess/chess';
import type { PrepRow } from '../../server/prep';
import type { PrepChoice } from './saved-search';

/** Where a family's box state is kept: per side, as a family name can come up on both. */
export const tickKey = (side: Side, family: string): string =>
  `${side} ${family}`;

/** Whether `row` is ticked: as the Player left it, else as it starts; never when it cannot be checked. */
export const isTicked = (
  row: PrepRow,
  side: Side,
  ticks: PrepChoice['ticks'],
): boolean =>
  row.checkable &&
  row.family !== null &&
  (ticks[tickKey(side, row.family)] ?? row.ticked);

/** How a row's opening meets the Player's repertoire, as its badge says (R-328). */
export type PrepBadge = 'covered' | 'gap' | 'notMet' | 'unmatched';

/** The badge of `row`; none for "Other" or a row with nothing to say. */
export function badgeOf(row: PrepRow): PrepBadge | null {
  if (row.family === null) return null;
  if (row.flag !== null) return 'gap';
  if (row.checkable) return 'covered';
  if (row.notMet) return 'notMet';
  return row.unmatched ? 'unmatched' : null;
}
