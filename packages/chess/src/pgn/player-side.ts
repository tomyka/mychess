/**
 * The side a PGN file is a repertoire for, read from its players (#330
 * decision 8): the importing account's names in the [White] or [Black]
 * header. The import page uses it as the side's default only; the player
 * still chooses.
 */
import type { Side } from '../repertoire/graph';
import type { PgnHeaders } from './split-games';
import { readableGames } from './text-games';

/**
 * A name as compared: composed letters (a decomposed "ė" matches a composed
 * one), trimmed, without case, the same in any locale.
 */
const fold = (name: string): string =>
  name.normalize('NFC').trim().toLowerCase();

/** The colour one game names the player in; null for neither or both. */
function sideIn(headers: PgnHeaders, names: ReadonlySet<string>): Side | null {
  const white = names.has(fold(headers['White'] ?? ''));
  const black = names.has(fold(headers['Black'] ?? ''));
  if (white === black) return null;
  return white ? 'white' : 'black';
}

/** The colour one game names the player in; null for neither or both. */
export function sideFromNames(
  headers: PgnHeaders,
  names: readonly string[],
): Side | null {
  return sideIn(headers, new Set(names.map(fold).filter((n) => n !== '')));
}

/**
 * The colour every game of `text` names one of `names` in, compared without
 * case or surrounding spaces; null when a game names none of them or both
 * sides, the games disagree, or there are none. A chunk of the text that
 * cannot be read is left out, as the import leaves it out.
 */
export function playerSide(
  text: string,
  names: readonly string[],
): Side | null {
  const wanted = new Set(names.map(fold).filter((n) => n !== ''));
  if (wanted.size === 0) return null;
  // An unreadable chunk is left out, as the import leaves it out.
  const sides = new Set(
    readableGames(text).map((g) => sideIn(g.headers, wanted)),
  );
  const [only = null] = sides;
  return sides.size === 1 ? only : null;
}
