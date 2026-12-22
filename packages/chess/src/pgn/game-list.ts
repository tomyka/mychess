/**
 * The games of a PGN file a repertoire import lists for the Player to choose
 * from (R-324), each with its number, name, opening and kind, and whether the
 * import took it.
 */
import { classifyKeys } from '../openings/classify';
import type { EcoEntry } from '../openings/data/eco';
import { START_KEY } from '../position-key';
import { gameKind, selectedByDefault, type GameKind } from './game-kind';
import { gameLines, type GameLine, type LinedGame } from './game-line';
import { gameNames } from './game-names';
import { mainLineMoves, type ReplayedMove } from './replay';
import type { PgnHeaders } from './split-games';

/** A valid game of the file, as the import lists it (R-324, R-325). */
export interface FileGame {
  /** Its 1-based number among the file's games, as skipped games cite it. */
  readonly game: number;
  /** The name the import gives it (R-63), or null. */
  readonly name: string | null;
  /**
   * The named line its main line reaches from the standard start (R-216),
   * which groups the list (R-325); null for none.
   */
  readonly opening: string | null;
  /** That named line's ECO code, or null. */
  readonly eco: string | null;
  readonly kind: GameKind;
  /** Whether this import took it. */
  readonly selected: boolean;
  /** How the list tells it apart within its group (R-325). */
  readonly line: GameLine;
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

/** The named line a main line from `root` reaches from the standard start. */
const openingOf = (
  root: string,
  line: readonly ReplayedMove[],
): EcoEntry | null =>
  root === START_KEY ? classifyKeys(line.map((move) => move.to)) : null;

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
 * marked as `selection` takes it, and told apart within its group (R-325).
 */
export function listGames(
  good: readonly ListedGame[],
  selection: GameSelection,
): FileGame[] {
  const names = gameNames(good.map((game) => game.headers));
  const lined = good.map((game, index): LinedGame & { name: string | null } => {
    const name = names[index] ?? null;
    const line = mainLineMoves(game.moves);
    const opening = openingOf(game.root, line);
    return {
      game: game.game,
      name,
      kind: gameKind(game.headers, name),
      opening: opening?.name ?? null,
      eco: opening?.code ?? null,
      root: game.root,
      line,
    };
  });
  return gameLines(lined).map(({ game, told }): FileGame => ({
    game: game.game,
    name: game.name,
    opening: game.opening,
    eco: game.eco,
    kind: game.kind,
    selected: takes(selection, game.game, game.kind),
    line: told,
  }));
}
