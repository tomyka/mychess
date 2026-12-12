/**
 * Where a PGN upload may go (R-101): a new repertoire of the side chosen, or
 * an existing repertoire of that side. Graph types only, so the browser can
 * list the targets without reaching the ECO table (S3 decision 17).
 */
import type { Side } from './graph';

/** An upload for `uploadSide` may join a repertoire of `repertoireSide`. */
export const mayJoin = (repertoireSide: Side, uploadSide: Side): boolean =>
  repertoireSide === uploadSide;

/** The repertoires an upload for `side` may join, in their order (R-101). */
export const importTargets = <T extends { readonly side: Side }>(
  repertoires: readonly T[],
  side: Side,
): T[] => repertoires.filter((repertoire) => mayJoin(repertoire.side, side));
