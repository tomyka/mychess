// How a line's moves are numbered when written out: `6.` before White's
// move, `6...` before Black's. A numbered move, and a line of them, is
// written one way everywhere, with its annotation signs (R-268):
// "6... a6!? ⩲".
import { sideToMove, START_KEY } from '../position-key';
import {
  variationOf,
  type RepertoireGraph,
  type RepertoireMove,
  type Side,
} from './graph';
import { annotatedSan, sanParts, type SanParts } from './nags';

/** A numbered move apart: its number ("6..."), then `sanParts`. */
export interface MoveParts extends SanParts {
  readonly number: string;
}

/** What a numbered move is written from: its SAN and its NAGs. */
export interface NumberedSan {
  readonly san: string;
  readonly nags: readonly number[];
}

/** How the moves after one root are numbered and written. */
export interface Numbering {
  /**
   * Half-moves from White's first move to the root's first move: 0 when
   * White moves first from the root, 1 when Black does.
   */
  readonly firstPly: number;
  /** The number before the move `ply` half-moves after the root: "6...". */
  readonly number: (ply: number) => string;
  /** Whether the move `ply` half-moves after the root is White's. */
  readonly isWhite: (ply: number) => boolean;
  /** The move at `ply` apart: number, SAN with move signs, position signs. */
  readonly parts: (ply: number, move: NumberedSan) => MoveParts;
  /** The move at `ply` as text: "6... a6!? ⩲". */
  readonly text: (ply: number, move: NumberedSan) => string;
}

/**
 * A numbered move's parts as text, the number and the move apart by
 * `space` (a no-break space keeps them on one line): "6... a6!? ⩲".
 */
export const numberedMoveText = (
  { number, move, position }: MoveParts,
  space = ' ',
): string => `${number}${space}${move}${position}`;

/** The number of full move `fullMove` for `side`: "6." or "6...". */
const fullMoveNumber = (fullMove: number, side: Side): string =>
  `${String(fullMove)}${side === 'black' ? '...' : '.'}`;

/**
 * The numbering of the moves after `rootKey`: the one place its side is
 * read. A position key has no move counter, so the root is move 1.
 */
export function numbering(rootKey: string): Numbering {
  const firstPly = sideToMove(rootKey) === 'b' ? 1 : 0;
  const isWhite = (ply: number): boolean => (ply + firstPly) % 2 === 0;
  const number = (ply: number): string =>
    fullMoveNumber(
      Math.floor((ply + firstPly) / 2) + 1,
      isWhite(ply) ? 'white' : 'black',
    );
  const parts = (ply: number, { san, nags }: NumberedSan): MoveParts => ({
    number: number(ply),
    ...sanParts(san, nags),
  });
  return {
    firstPly,
    number,
    isWhite,
    parts,
    text: (ply, move) => numberedMoveText(parts(ply, move)),
  };
}

/** The numbering from the standard start position, White's first move ply 0. */
export const START_NUMBERING: Numbering = numbering(START_KEY);

/**
 * The numbering of variation `variationId`'s moves, from its root; from the
 * start position for a variation `graph` does not have (one just removed).
 */
export const variationNumbering = (
  graph: RepertoireGraph,
  variationId: string,
): Numbering =>
  numbering(variationOf(graph, variationId)?.rootKey ?? START_KEY);

/** `move`, the last of `path` from variation `variationId`'s root, apart. */
export const pathMoveParts = (
  graph: RepertoireGraph,
  variationId: string,
  path: readonly RepertoireMove[],
  move: NumberedSan,
): MoveParts =>
  variationNumbering(graph, variationId).parts(path.length - 1, move);

/** `move`, the last of `path` from variation `variationId`'s root: "6... a6!?". */
export const pathMoveText = (
  graph: RepertoireGraph,
  variationId: string,
  path: readonly RepertoireMove[],
  move: NumberedSan,
): string => numberedMoveText(pathMoveParts(graph, variationId, path, move));

/**
 * `san`, `side`'s move at full move `fullMove`, as every numbered move is
 * written (R-268): "2. Bf4" for White, "5... a6" for Black.
 */
export const numberedMove = (
  fullMove: number,
  side: Side,
  san: string,
): string =>
  numberedMoveText({
    number: fullMoveNumber(fullMove, side),
    move: san,
    position: '',
  });

/** Before a line written from past its root: "… 5. a4 Bf5". */
const FROM_LATER = '…';

/**
 * "1. e4! c6 2. d4": a line's moves from a variation's root as one string,
 * each with its signs (R-268), a number before the first move written and
 * before every White move. From `fromPly` on, it starts with "…" and keeps
 * the root's numbering: "… 2. d4 d5".
 */
export function lineText(
  moves: readonly NumberedSan[],
  numbered: Numbering,
  fromPly = 0,
): string {
  const words = moves.slice(fromPly).map((move, index) => {
    const ply = fromPly + index;
    return index === 0 || numbered.isWhite(ply)
      ? numbered.text(ply, move)
      : annotatedSan(move.san, move.nags);
  });
  return (fromPly === 0 ? words : [FROM_LATER, ...words]).join(' ');
}

/** How many moves every line starts with. */
function sharedLength(lines: readonly (readonly NumberedSan[])[]): number {
  const [first, ...rest] = lines;
  if (first === undefined) return 0;
  let length = 0;
  while (
    length < first.length &&
    rest.every((line) => line[length]?.san === first[length]?.san)
  )
    length += 1;
  return length;
}

/**
 * A variation's trunk: the moves all its lines share, less one so every line
 * keeps at least its last move; none for a lone line.
 */
function trunkLength(lines: readonly (readonly NumberedSan[])[]): number {
  if (lines.length < 2) return 0;
  const shortest = Math.min(...lines.map((line) => line.length));
  return Math.max(0, Math.min(sharedLength(lines), shortest - 1));
}

/**
 * Each of a variation's lines (moves from the variation root) written from where
 * it leaves the variation's trunk, numbered from the root: "… 5. a4 Bf5"
 * rather than the whole line from move 1. A lone line is written whole.
 */
export function lineTextsFromTrunk(
  lines: readonly (readonly NumberedSan[])[],
  numbered: Numbering,
): string[] {
  const from = trunkLength(lines);
  return lines.map((moves) => lineText(moves, numbered, from));
}
