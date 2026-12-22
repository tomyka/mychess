/**
 * How the import tells apart the games of one group (R-325): by the move
 * where a game's main line leaves the group's earlier games, with the moves
 * just before it, and its length.
 */
import { moveKey } from '../repertoire/graph';
import { lineText, numbering, type Numbering } from '../repertoire/notation';
import { groupKey, type GroupedGame } from './game-groups';
import type { ReplayedMove } from './replay';

/** How many half-moves before the divergence move are written. */
const LEAD_PLIES = 3;

/** A game's line as the import's game list writes it (R-325). */
export interface GameLine {
  /**
   * The moves just before `move` (up to three half-moves, "… 2. Nc3 Nf6
   * 3. Bf4"), or the last moves of the line when `move` is null; '' for
   * none.
   */
  readonly lead: string;
  /**
   * The first move of its main line that no earlier game of its group
   * shares ("3... c5"). For the group's first game: its first move past
   * the moves the whole group shares, or its last move when it has no
   * other. Null when an earlier game of the group holds its whole line.
   */
  readonly move: string | null;
  /** That earlier game's number, when `move` is null; else null. */
  readonly within: number | null;
  /** Its main line's length in full moves. */
  readonly fullMoves: number;
}

/** A game of the file with its main line, as the list reads it. */
export interface LinedGame extends GroupedGame {
  /** Its root position's key. */
  readonly root: string;
  /** Its main line's moves. */
  readonly line: readonly ReplayedMove[];
}

/** A game with its group's key and its main line's move keys. */
interface Keyed<T extends LinedGame = LinedGame> {
  readonly game: T;
  readonly group: string;
  readonly keys: readonly string[];
}

/** How many leading move keys `a` and `b` share. */
function commonPrefix(a: readonly string[], b: readonly string[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/** Its full moves: from the root's first move to its last. */
const fullMovesOf = (game: LinedGame, numbered: Numbering): number =>
  Math.ceil((game.line.length + numbered.firstPly) / 2);

/** `game`'s line told apart at half-move `ply` of its main line. */
function toldAt(game: LinedGame, ply: number): GameLine {
  const numbered = numbering(game.root);
  const move = game.line[ply];
  const fullMoves = fullMovesOf(game, numbered);
  if (move === undefined) return held(game, null);
  const lead = lineText(
    game.line.slice(0, ply),
    numbered,
    Math.max(0, ply - LEAD_PLIES),
  );
  return { lead, move: numbered.text(ply, move), within: null, fullMoves };
}

/** `game`'s line, all of it held by game `within` (null: by none). */
function held(game: LinedGame, within: number | null): GameLine {
  const numbered = numbering(game.root);
  const from = Math.max(0, game.line.length - LEAD_PLIES);
  const lead = lineText(game.line, numbered, from);
  return { lead, move: null, within, fullMoves: fullMovesOf(game, numbered) };
}

/**
 * The first game of a group: told apart at its first move past the moves
 * every game of `group` shares, or at its last move.
 */
function firstOfGroup(own: Keyed, group: readonly Keyed[]): GameLine {
  const shared = Math.min(...group.map((o) => commonPrefix(own.keys, o.keys)));
  const ply = Math.min(shared, own.keys.length - 1);
  return toldAt(own.game, ply);
}

/**
 * A later game of a group: told apart at its first move no game of
 * `earlier` shares, or held by the first of them that holds its whole line.
 */
function laterInGroup(own: Keyed, earlier: readonly Keyed[]): GameLine {
  const shared = earlier.map((o) => commonPrefix(own.keys, o.keys));
  const holder = earlier[shared.indexOf(own.keys.length)];
  if (holder !== undefined) return held(own.game, holder.game.game);
  return toldAt(own.game, Math.max(...shared));
}

/**
 * Each of `games` with its line as the list writes it (R-325), in the order
 * given, which is the file's: each game is told apart from the earlier
 * games of its group (`groupKey`).
 */
export function gameLines<T extends LinedGame>(
  games: readonly T[],
): { readonly game: T; readonly told: GameLine }[] {
  const keyed = games.map((game): Keyed<T> => ({
    game,
    group: groupKey(game),
    keys: game.line.map((move) => moveKey(move.from, move.san)),
  }));
  return keyed.map((own, index) => {
    const group = keyed.filter((o) => o.group === own.group);
    const earlier = keyed.slice(0, index).filter((o) => o.group === own.group);
    const told =
      earlier.length === 0
        ? firstOfGroup(own, group)
        : laterInGroup(own, earlier);
    return { game: own.game, told };
  });
}
