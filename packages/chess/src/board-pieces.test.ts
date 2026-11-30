import { Chess } from 'chess.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardPieces } from './board-pieces';
import { positionKey, START_KEY } from './position-key';

describe('boardPieces', () => {
  it('reads the start position', () => {
    const pieces = boardPieces(START_KEY);
    expect(pieces).toHaveLength(32);
    expect(pieces).toContainEqual({
      file: 4,
      rank: 0,
      color: 'white',
      role: 'king',
    });
    expect(pieces).toContainEqual({
      file: 3,
      rank: 7,
      color: 'black',
      role: 'queen',
    });
    expect(pieces).toContainEqual({
      file: 0,
      rank: 6,
      color: 'black',
      role: 'pawn',
    });
    expect(pieces).toContainEqual({
      file: 6,
      rank: 0,
      color: 'white',
      role: 'knight',
    });
  });

  it('reads a position after 1.e4', () => {
    const key = positionKey(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    );
    const pieces = boardPieces(key);
    expect(pieces).toContainEqual({
      file: 4,
      rank: 3,
      color: 'white',
      role: 'pawn',
    });
    expect(pieces).not.toContainEqual({
      file: 4,
      rank: 1,
      color: 'white',
      role: 'pawn',
    });
  });

  it('matches chess.js square by square on any reachable position', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 40 }), (choices) => {
        const game = new Chess();
        for (const choice of choices) {
          const moves = game.moves();
          if (moves.length === 0) break;
          game.move(moves[choice % moves.length] ?? '');
        }
        // chess.js's board() runs from rank 8 down, file a first.
        const expected = game.board().flatMap((row, r) =>
          row.flatMap((square, file) =>
            square === null
              ? []
              : [
                  {
                    file,
                    rank: 7 - r,
                    color: square.color === 'w' ? 'white' : 'black',
                    role: ROLE_OF[square.type],
                  },
                ],
          ),
        );
        expect(boardPieces(positionKey(game.fen()))).toEqual(expected);
      }),
      { numRuns: 50 },
    );
  });

  it('throws on a placement without eight ranks', () => {
    expect(() => boardPieces('rnbqkbnr/ppp w - -')).toThrow();
  });

  it('throws on a rank that is not eight squares', () => {
    expect(() =>
      boardPieces('rnbqkbnr/pppppppp/8/8/4P2/8/PPPP1PPP/RNBQKBNR b KQkq -'),
    ).toThrow();
    expect(() =>
      boardPieces('rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'),
    ).toThrow();
  });

  it('throws on a letter that is not a piece', () => {
    expect(() =>
      boardPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNX w KQkq -'),
    ).toThrow();
  });
});

const ROLE_OF = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
} as const;
