import { Chess } from 'chess.js';

const UCI_MOVE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

/**
 * An engine's line from `fen` (UCI long algebraic: e2e4, a7a8q) in SAN,
 * up to the first move that is malformed or not legal there. A move
 * chess.js plays differently from how it is written (e2e4q, a promotion
 * with no piece) is not legal: a saved line must be exactly what it says.
 */
export function uciLineToSan(fen: string, uci: readonly string[]): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (const move of uci) {
    const parts = UCI_MOVE.exec(move);
    if (parts === null) break;
    const [, from = '', to = '', promotion] = parts;
    try {
      const played =
        promotion === undefined
          ? chess.move({ from, to })
          : chess.move({ from, to, promotion });
      if (played.lan !== move) break;
      san.push(played.san);
    } catch {
      break; // chess.js throws on an illegal move: the line ends here
    }
  }
  return san;
}
