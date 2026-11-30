/**
 * The pieces of a position key, square by square, for a static board (the
 * repertoire card's thumbnail, R-241). Keys come from `positionKey`, so a
 * placement that is not eight ranks of eight squares is a programmer error.
 */
import type { Side } from './repertoire/graph';

export type PieceRole =
  'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export interface PlacedPiece {
  /** 0 is the a-file. */
  readonly file: number;
  /** 0 is the first rank. */
  readonly rank: number;
  readonly color: Side;
  readonly role: PieceRole;
}

const ROLES: Readonly<Partial<Record<string, PieceRole>>> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** The empty squares a placement digit stands for: 1 to 8, else 0. */
const emptySquares = (char: string): number =>
  /^[1-8]$/.test(char) ? Number(char) : 0;

function rankPieces(row: string, rank: number): PlacedPiece[] {
  const pieces: PlacedPiece[] = [];
  let file = 0;
  for (const char of row) {
    const empty = emptySquares(char);
    if (empty > 0) {
      file += empty;
      continue;
    }
    const role = ROLES[char.toLowerCase()];
    if (role === undefined) throw new Error(`not a placement: ${row}`);
    const color = char === char.toLowerCase() ? 'black' : 'white';
    pieces.push({ file, rank, color, role });
    file += 1;
  }
  if (file !== 8) throw new Error(`not a placement: ${row}`);
  return pieces;
}

/** The pieces of `key`, rank 8 first, each rank from the a-file. */
export function boardPieces(key: string): PlacedPiece[] {
  const [placement = ''] = key.split(' ');
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error(`not a position key: ${key}`);
  return rows.flatMap((row, index) => rankPieces(row, 7 - index));
}
