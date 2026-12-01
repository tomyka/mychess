import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { positionKey, START_KEY } from '../position-key';
import { emptyGraph, type RepertoireGraph, type Side } from './graph';
import { repertoireOpening, splitPosition } from './split-position';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

/** The position after the first move of `g` written `san`. */
function after(g: RepertoireGraph, san: string): string {
  const move = g.moves.find((m) => m.san === san);
  if (move === undefined) throw new Error(`no move ${san}`);
  return move.to;
}

describe('splitPosition (R-241)', () => {
  it('is the start position for an empty repertoire', () => {
    expect(splitPosition(emptyGraph('white'))).toBe(START_KEY);
    expect(splitPosition(emptyGraph('black'))).toBe(START_KEY);
  });

  it('is the last position of a line without a branch', () => {
    const g = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'Bc4'));
  });

  it('is the first position with more than one move', () => {
    const g = graph('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'e4'));
  });

  it('is the root when the first move already branches', () => {
    const g = graph('1. e4 (1. d4 d5) 1... c6 *', 'black');
    expect(splitPosition(g)).toBe(START_KEY);
  });

  it('follows the main line past a single answer to a later branch', () => {
    const g = graph('1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'Nf3'));
  });

  it('reads variation 1 only, whatever another variation holds there (R-245)', () => {
    // Variation 2 plays 1... c5 from the position after 1.e4, which variation 1
    // reaches with a single move: variation 1 has no branch.
    const g = graph(
      '[Event "A"]\n\n1. e4 e5 2. Nf3 *\n\n[Event "B"]\n\n1. e4 c5 *',
      'white',
    );
    expect(g.variations).toHaveLength(2);
    expect(splitPosition(g)).toBe(after(g, 'Nf3'));
  });

  it('walks from variation 1’s own first position when it starts from a FEN', () => {
    // After 1. e4, Black to move: the variation's root, not the start position.
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const branching = graph(
      `[FEN "${fen}"]\n[SetUp "1"]\n\n1... e5 (1... c5 2. Nf3) 2. Nf3 *`,
      'white',
    );
    expect(splitPosition(branching)).toBe(positionKey(fen));
    expect(splitPosition(branching)).not.toBe(START_KEY);
    const single = graph(
      `[FEN "${fen}"]\n[SetUp "1"]\n\n1... e5 2. Nf3 Nc6 3. Bc4 *`,
      'white',
    );
    expect(splitPosition(single)).toBe(after(single, 'Bc4'));
  });

  it('is the root of variation 1 when it has no move', () => {
    const g: RepertoireGraph = {
      ...emptyGraph('white'),
      variations: [
        {
          id: 'c1',
          rootKey: START_KEY,
          intro: null,
          nameSource: { kind: 'index', number: 1 },
        },
      ],
    };
    expect(splitPosition(g)).toBe(START_KEY);
  });

  it('stops on a line that returns to a position it passed', () => {
    const g = graph('1. Nf3 Nf6 2. Ng1 Ng8 *', 'white');
    expect(splitPosition(g)).toBe(START_KEY);
  });
});

describe('repertoireOpening (R-258)', () => {
  it('is the family of the split position’s name', () => {
    const najdorf = graph(
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 *',
      'black',
    );
    expect(repertoireOpening(najdorf)).toBe('Sicilian Defense');
  });

  it('falls back to the last named position before an unnamed split position', () => {
    // The split position after 6... h6 is no named line; the Najdorf is.
    const g = graph(
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. a3 h6 7. h3 (7. g3) *',
      'black',
    );
    expect(repertoireOpening(g)).toBe('Sicilian Defense');
  });

  it('reads only up to the split position, not past the branch', () => {
    // The split is the start position: 1. e4 and 1. d4 both follow it.
    const g = graph('1. e4 (1. d4 d5) 1... c5 *', 'black');
    expect(repertoireOpening(g)).toBeNull();
  });

  it('is null for an empty repertoire', () => {
    expect(repertoireOpening(emptyGraph('white'))).toBeNull();
  });
});
