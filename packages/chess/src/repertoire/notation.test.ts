import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { positionKey, START_KEY } from '../position-key';
import { emptyGraph, type RepertoireGraph, type RepertoireMove } from './graph';
import {
  variationNumbering,
  lineText,
  lineTextsFromTrunk,
  numberedMove,
  numberedMoveText,
  numbering,
  pathMoveParts,
  pathMoveText,
  START_NUMBERING,
} from './notation';

const BLACK_ROOT = positionKey(
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
);
const FROM_BLACK = numbering(BLACK_ROOT);

const plain = (san: string) => ({ san, nags: [] });
/** Moves without NAGs, by their SAN. */
const moves = (...sans: string[]) => sans.map(plain);

describe('numbering', () => {
  it('numbers White and Black moves from a root with White to move', () => {
    const { number } = START_NUMBERING;
    expect([0, 1, 2, 3].map(number)).toEqual(['1.', '1...', '2.', '2...']);
  });

  it('numbers from a root with Black to move', () => {
    const { number } = FROM_BLACK;
    expect([0, 1, 2].map(number)).toEqual(['1...', '2.', '2...']);
  });

  it('counts its first move’s half-moves from White’s first move', () => {
    expect(START_NUMBERING.firstPly).toBe(0);
    expect(FROM_BLACK.firstPly).toBe(1);
  });

  it('is the start position’s numbering as START_NUMBERING', () => {
    expect(START_NUMBERING.text(3, plain('d5'))).toBe(
      numbering(START_KEY).text(3, plain('d5')),
    );
  });

  it('is White on the even plies from a root with White to move', () => {
    const { isWhite } = START_NUMBERING;
    expect([0, 1, 2, 3].map(isWhite)).toEqual([true, false, true, false]);
  });

  it('is White on the odd plies from a root with Black to move', () => {
    const { isWhite } = FROM_BLACK;
    expect([0, 1, 2].map(isWhite)).toEqual([false, true, false]);
  });

  it('agrees with its numbers: White’s number has no dots after it', () => {
    for (const { number, isWhite } of [START_NUMBERING, FROM_BLACK])
      for (let ply = 0; ply < 6; ply += 1)
        expect(isWhite(ply)).toBe(!number(ply).endsWith('...'));
  });

  it('writes a move apart: its number, SAN with move signs, position signs', () => {
    expect(START_NUMBERING.parts(11, { san: 'a6', nags: [5, 14] })).toEqual({
      number: '6...',
      move: 'a6!?',
      position: ' ⩲',
    });
  });

  it('writes a move with its signs (R-268): "6... a6!? ⩲"', () => {
    expect(START_NUMBERING.text(11, { san: 'a6', nags: [5, 14] })).toBe(
      '6... a6!? ⩲',
    );
  });

  it('writes a move without signs as its number and SAN', () => {
    expect(START_NUMBERING.text(0, plain('e4'))).toBe('1. e4');
    expect(FROM_BLACK.text(1, plain('Nf3'))).toBe('2. Nf3');
  });

  it('writes the text as its parts joined', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(START_KEY, BLACK_ROOT),
        fc.nat({ max: 300 }),
        fc.constantFrom('e4', 'a6', 'Nxe5+', 'O-O-O', 'exd8=Q#'),
        fc.uniqueArray(fc.integer({ min: 1, max: 255 }), { maxLength: 4 }),
        (root, ply, san, nags) => {
          const numbered = numbering(root);
          const parts = numbered.parts(ply, { san, nags });
          const text = numbered.text(ply, { san, nags });
          expect(text).toBe(`${parts.number} ${parts.move}${parts.position}`);
          expect(numberedMoveText(parts)).toBe(text);
        },
      ),
    );
  });
});

describe('numberedMoveText', () => {
  it('joins the number and the move with the given space', () => {
    expect(
      numberedMoveText({ number: '3.', move: 'e5!', position: ' =' }, ' '),
    ).toBe('3. e5! =');
  });
});

describe('variationNumbering', () => {
  const graph = (rootKey: string): RepertoireGraph => ({
    ...emptyGraph('white'),
    variations: [
      {
        id: 'c1',
        rootKey,
        intro: null,
        nameSource: { kind: 'index', number: 1 },
      },
    ],
  });

  it('numbers from the variation’s root', () => {
    expect(variationNumbering(graph(BLACK_ROOT), 'c1').number(0)).toBe('1...');
    expect(variationNumbering(graph(START_KEY), 'c1').number(0)).toBe('1.');
  });

  it('numbers from the start position for a variation the graph lacks', () => {
    expect(variationNumbering(graph(BLACK_ROOT), 'gone').number(0)).toBe('1.');
  });

  it('writes the last move of a path from the variation’s root, with its signs', () => {
    const move = (san: string, nags: number[] = []): RepertoireMove => ({
      from: BLACK_ROOT,
      to: BLACK_ROOT,
      san,
      uci: '',
      arrows: [],
      circles: [],
      comment: null,
      nags,
      variations: ['c1'],
    });
    const path = [move('c5'), move('Nf3', [1])];
    const last = path[1] ?? move('none');
    expect(pathMoveParts(graph(BLACK_ROOT), 'c1', path, last)).toEqual({
      number: '2.',
      move: 'Nf3!',
      position: '',
    });
    expect(pathMoveText(graph(BLACK_ROOT), 'c1', path, last)).toBe('2. Nf3!');
  });
});

describe('numberedMove', () => {
  it('writes a White move with its number and a space', () => {
    expect(numberedMove(2, 'white', 'Bf4')).toBe('2. Bf4');
  });

  it('writes a Black move as every numbered move: ellipsis, then a space (R-268)', () => {
    expect(numberedMove(5, 'black', 'a6')).toBe('5... a6');
  });
});

describe('lineText', () => {
  it('numbers the first move and every White move from a White root', () => {
    expect(lineText(moves('e4', 'c6', 'd4', 'd5', 'e5'), START_NUMBERING)).toBe(
      '1. e4 c6 2. d4 d5 3. e5',
    );
  });

  it('numbers a Black first move with an ellipsis', () => {
    expect(lineText(moves('c6', 'd4', 'd5'), FROM_BLACK)).toBe(
      '1... c6 2. d4 d5',
    );
  });

  it('writes each move with its signs (R-268)', () => {
    const line = [
      { san: 'e4', nags: [1] },
      { san: 'c6', nags: [14] },
      { san: 'd4', nags: [] },
    ];
    expect(lineText(line, START_NUMBERING)).toBe('1. e4! c6 ⩲ 2. d4');
  });

  it('is empty for no moves', () => {
    expect(lineText([], START_NUMBERING)).toBe('');
  });

  it('writes from a later move after "…", numbered from the root', () => {
    const line = moves('e4', 'c6', 'd4', 'd5', 'e5');
    expect(lineText(line, START_NUMBERING, 2)).toBe('… 2. d4 d5 3. e5');
    expect(lineText(line.slice(0, 4), START_NUMBERING, 3)).toBe('… 2... d5');
  });
});

describe('lineTextsFromTrunk', () => {
  it('writes each line from where it leaves the variation trunk', () => {
    const trunk = ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'];
    const lines = [moves(...trunk, 'a4', 'Bf5'), moves(...trunk, 'e4', 'b5')];
    expect(lineTextsFromTrunk(lines, START_NUMBERING)).toEqual([
      '… 5. a4 Bf5',
      '… 5. e4 b5',
    ]);
  });

  it('numbers a Black move after the trunk with an ellipsis', () => {
    const lines = [
      moves('e4', 'c5', 'Nf3', 'e6'),
      moves('e4', 'c5', 'Nf3', 'd6'),
    ];
    expect(lineTextsFromTrunk(lines, START_NUMBERING)).toEqual([
      '… 2... e6',
      '… 2... d6',
    ]);
  });

  it('writes a one-line variation in full', () => {
    expect(lineTextsFromTrunk([moves('e4', 'e5')], START_NUMBERING)).toEqual([
      '1. e4 e5',
    ]);
  });

  it('writes the moves with their signs (R-268)', () => {
    const lines = [
      [plain('e4'), { san: 'c5', nags: [3] }],
      [plain('e4'), { san: 'e5', nags: [16] }],
    ];
    expect(lineTextsFromTrunk(lines, START_NUMBERING)).toEqual([
      '… 1... c5!!',
      '… 1... e5 ±',
    ]);
  });

  it('numbers a Black-first variation from 1...', () => {
    // 1... e5 2. Nf3 is the trunk; the lines part at Black's second move.
    const lines = [moves('e5', 'Nf3', 'Nc6'), moves('e5', 'Nf3', 'd6')];
    expect(lineTextsFromTrunk(lines, FROM_BLACK)).toEqual([
      '… 2... Nc6',
      '… 2... d6',
    ]);
  });

  it('writes a line that ends inside the trunk from its last move', () => {
    const lines = [moves('e4', 'e5'), moves('e4', 'e5', 'Nf3')];
    expect(lineTextsFromTrunk(lines, START_NUMBERING)).toEqual([
      '… 1... e5',
      '… 1... e5 2. Nf3',
    ]);
  });

  it('writes nothing for no lines', () => {
    expect(lineTextsFromTrunk([], START_NUMBERING)).toEqual([]);
  });
});
