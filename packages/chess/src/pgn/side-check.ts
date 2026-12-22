/**
 * Whether an upload looks imported for the wrong side (#364, R-214): a
 * Black repertoire imported as White keeps White's first move and leaves
 * every other one out as a second answer, so most of its games lose moves.
 */
import { otherSide, type Side } from '../repertoire/graph';
import { importPgn, type ImportedRepertoire } from './import-pgn';
import type { Skipped } from './skipped';

/** The file's games that lost at least one second answer, by number. */
function gamesLosingAnswers(skipped: readonly Skipped[]): Set<number> {
  return new Set(
    skipped
      .filter((item) => item.reason === 'pgn.secondAnswer')
      .map((item) => item.game),
  );
}

/**
 * The games read: each that became a variation, and each that lost all its
 * moves as second answers and so became none.
 */
const gamesRead = (
  imported: ImportedRepertoire,
  losing: ReadonlySet<number>,
): number => new Set([...Object.values(imported.pgnGames), ...losing]).size;

/**
 * The other side, when `imported` (`text` imported for `side`) lost second
 * answers in most of its games and the other side would lose them in fewer;
 * otherwise null. The other side is imported only when the first test holds,
 * with the games `imported` took.
 */
export function suggestedSide(
  text: string,
  side: Side,
  imported: ImportedRepertoire,
): Side | null {
  const losing = gamesLosingAnswers(imported.skipped);
  if (losing.size * 2 <= gamesRead(imported, losing)) return null;
  const other = otherSide(side);
  // The same games as `imported` took (R-324), so a left-out test or played
  // game never sways the side.
  const selected = imported.games.filter((g) => g.selected).map((g) => g.game);
  const asOther = importPgn(text, other, selected);
  return asOther.ok &&
    gamesLosingAnswers(asOther.value.skipped).size < losing.size
    ? other
    : null;
}
