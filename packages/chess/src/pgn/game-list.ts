/**
 * The games of a PGN file a repertoire import lists for the Player to choose
 * from (R-324), each with its number, name, opening and kind, and whether the
 * import took it.
 */
import { classify } from '../openings/classify';
import { START_KEY } from '../position-key';
import { gameKind, selectedByDefault, type GameKind } from './game-kind';
import { gameNames } from './game-names';
import { mainLine, type ReplayedMove } from './replay';
import type { PgnHeaders } from './split-games';

/** A valid game of the file, as the import lists it (R-324). */
export interface FileGame {
  /** Its 1-based number among the file's games, as skipped games cite it. */
  readonly game: number;
  /** The name the import gives it (R-63), or null. */
  readonly name: string | null;
  /**
   * The named line its main line reaches from the standard start (R-216),
   * to tell games without a name apart; null for none.
   */
  readonly opening: string | null;
  readonly kind: GameKind;
  /** Whether this import took it. */
  readonly selected: boolean;
}

/**
 * Which games an import takes: all of them, the default (every game but
 * tests and played games, R-324), or those numbered (1-based, as in
 * `FileGame`).
 */
export type GameSelection = 'all' | 'default' | readonly number[];

/** A game that replayed, as the list reads it. */
export interface ListedGame {
  readonly game: number;
  readonly headers: PgnHeaders;
  /** Its root position's key. */
  readonly root: string;
  readonly moves: readonly ReplayedMove[];
}

/** Whether `selection` takes game number `game` of `kind`. */
function takes(
  selection: GameSelection,
  game: number,
  kind: GameKind,
): boolean {
  if (selection === 'all') return true;
  if (selection === 'default') return selectedByDefault(kind);
  return selection.includes(game);
}

/** The named line `game`'s main line reaches from the standard start. */
const openingOf = (game: ListedGame): string | null =>
  game.root === START_KEY
    ? (classify(mainLine(game.moves))?.name ?? null)
    : null;

/**
 * Whether `selection` names a game the file does not have: a number below 1
 * or past its `count` games.
 */
export const outsideFile = (selection: GameSelection, count: number): boolean =>
  typeof selection !== 'string' &&
  selection.some((game) => !Number.isInteger(game) || game < 1 || game > count);

/**
 * The file's valid games, `good`, in file order, each named as the import
 * names it (over all of them, so a selection never renames a game) and
 * marked as `selection` takes it.
 */
export function listGames(
  good: readonly ListedGame[],
  selection: GameSelection,
): FileGame[] {
  const names = gameNames(good.map((game) => game.headers));
  return good.map((game, index) => {
    const name = names[index] ?? null;
    const kind = gameKind(game.headers, name);
    return {
      game: game.game,
      name,
      opening: openingOf(game),
      kind,
      selected: takes(selection, game.game, kind),
    };
  });
}
