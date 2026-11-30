import { boardPieces, type BoardMove, type PlacedPiece } from '@mychess/chess';
import type { Key } from '@lichess-org/chessground/types';

const SQUARE = /^[a-h][1-8]$/;

/** Is `value` a board square chessground knows? */
export function isKey(value: string): value is Key {
  return SQUARE.test(value);
}

/** The two squares of a UCI move, or none for anything else. */
export function squaresOf(uci: string): Key[] {
  const orig = uci.slice(0, 2);
  const dest = uci.slice(2, 4);
  return isKey(orig) && isKey(dest) ? [orig, dest] : [];
}

/** Chessground's destinations map from the position's legal moves. */
export function destsOf(moves: readonly BoardMove[]): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  for (const { orig, dest } of moves) {
    if (!isKey(orig) || !isKey(dest)) continue;
    const list = dests.get(orig) ?? [];
    if (!list.includes(dest)) list.push(dest);
    dests.set(orig, list);
  }
  return dests;
}

/** A piece as the board's announcements name it (`board.pieces`). */
export type BoardPiece = Pick<PlacedPiece, 'color' | 'role'>;

/**
 * The piece on `square` of a FEN's board, or null: the board's cursor
 * announcement reads it without chess.js (plan Task 16), from the same
 * placement reader as the card's thumbnail.
 */
export function pieceAt(fen: string, square: Key): BoardPiece | null {
  const file = 'abcdefgh'.indexOf(square.charAt(0));
  const rank = Number(square.charAt(1)) - 1;
  const piece = boardPieces(fen).find(
    (p) => p.file === file && p.rank === rank,
  );
  return piece === undefined ? null : { color: piece.color, role: piece.role };
}
