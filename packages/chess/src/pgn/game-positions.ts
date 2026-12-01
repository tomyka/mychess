/**
 * The positions of a stored game's main line, for the viewer (#434): the
 * start, then one per move with the move's squares. Stops at a move that is
 * not legal (a stored game was replayed once, so this is only a guard).
 */
import { Chess } from 'chess.js';

export interface GamePosition {
  readonly fen: string;
  /** The move that led here; null at the start. */
  readonly san: string | null;
  /** Its from and to squares; empty at the start. */
  readonly lastMove: readonly string[];
  /** Whether the side to move is in check. */
  readonly check: boolean;
}

export function gamePositions(moves: readonly string[]): GamePosition[] {
  const chess = new Chess();
  const positions: GamePosition[] = [
    { fen: chess.fen(), san: null, lastMove: [], check: false },
  ];
  for (const san of moves) {
    try {
      const played = chess.move(san);
      positions.push({
        fen: chess.fen(),
        san: played.san,
        lastMove: [played.from, played.to],
        check: chess.inCheck(),
      });
    } catch {
      return positions;
    }
  }
  return positions;
}
