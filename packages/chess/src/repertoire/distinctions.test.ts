import { describe, expect, it } from 'vitest';
import { imported, AFTER_E4_E5_TAG } from '../pgn/test-support';
import { START_KEY } from '../position-key';
import { variationDistinctions } from './distinctions';
import type { Variation, RepertoireGraph } from './graph';

const graphOf = (text: string, side: 'white' | 'black' = 'black') =>
  imported(text, side).graph;

const renamed = (
  graph: RepertoireGraph,
  id: string,
  nameSource: Variation['nameSource'],
): RepertoireGraph => ({
  ...graph,
  variations: graph.variations.map((c) =>
    c.id === id ? { ...c, nameSource } : c,
  ),
});

const ADVANCE = '1. e4 c6 2. d4 d5 3. e5 Bf5 *';
const CLASSICAL = '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 *';
const TWO_KNIGHTS = '1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 *';

/**
 * The main lines of the coach persona's fixture
 * (apps/web/e2e/fixtures/karo-kan.pgn), whose variations 1 (B12) and 5 (B11)
 * share the title "Karo-Kano gynyba" (#301).
 */
const KARO_KAN = [
  '1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2 c5 6. Be3 Nd7 7. O-O Ne7 8. c4 dxc4 9. Na3 Nd5 10. Nxc4 Nxe3 11. Nxe3 Be4 *',
  '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6 *',
  '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6 6. Bf4 Bg4 7. Qb3 Qd7 8. Nd2 e6 9. Ngf3 Bd6 10. Bxd6 Qxd6 *',
  '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4 Nf6 5. Nc3 e6 6. Nf3 Be7 7. cxd5 Nxd5 8. Bd3 Nc6 9. O-O O-O 10. Re1 Bf6 *',
  '1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 4. h3 Bxf3 5. Qxf3 e6 6. d4 Nf6 7. Bd3 dxe4 8. Nxe4 Qxd4 9. c3 Qd8 10. O-O Nbd7 *',
].join('\n\n');

describe('variationDistinctions (R-158)', () => {
  it('gives each variation its ECO code and the first move it does not share', () => {
    const graph = graphOf(`${ADVANCE}\n\n${CLASSICAL}\n\n${TWO_KNIGHTS}`);
    const d = variationDistinctions(graph);
    expect(d.get('c1')).toEqual({
      eco: 'B12',
      firstMove: { number: '3.', move: 'e5', position: '' },
    });
    expect(d.get('c2')).toEqual({
      eco: 'B18',
      firstMove: { number: '3.', move: 'Nc3', position: '' },
    });
    expect(d.get('c3')).toEqual({
      eco: 'B11',
      firstMove: { number: '2.', move: 'Nc3', position: '' },
    });
    expect([...d.keys()]).toEqual(['c1', 'c2', 'c3']);
  });

  it('takes the deepest divergence over all other variations', () => {
    // c1 parts from c3 at ply 2 but from c2 only at ply 4.
    const graph = graphOf(`${ADVANCE}\n\n${TWO_KNIGHTS}\n\n${CLASSICAL}`);
    expect(variationDistinctions(graph).get('c1')?.firstMove).toEqual({
      number: '3.',
      move: 'e5',
      position: '',
    });
  });

  it('has no first move for a main line that is a prefix of another', () => {
    const graph = graphOf(`1. e4 c6 2. d4 *\n\n${ADVANCE}`);
    const d = variationDistinctions(graph);
    expect(d.get('c1')?.firstMove).toBeNull();
    expect(d.get('c2')?.firstMove).toEqual({
      number: '2...',
      move: 'd5',
      position: '',
    });
  });

  it('parts transposed lines at their first different move', () => {
    const graph = graphOf(
      '1. d4 Nf6 2. c4 e6 3. Nc3 *\n\n1. c4 e6 2. d4 Nf6 3. Nf3 *',
    );
    const d = variationDistinctions(graph);
    expect(d.get('c1')?.firstMove).toEqual({
      number: '1.',
      move: 'd4',
      position: '',
    });
    expect(d.get('c2')?.firstMove).toEqual({
      number: '1.',
      move: 'c4',
      position: '',
    });
  });

  it('has no first move for a main line equal to another', () => {
    const graph = graphOf(`${ADVANCE}\n\n${ADVANCE}`);
    const d = variationDistinctions(graph);
    expect(d.get('c1')?.firstMove).toBeNull();
    expect(d.get('c2')?.firstMove).toBeNull();
  });

  it('gives a FEN-rooted variation no ECO code unless its name source has one', () => {
    const fen = 'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const graph = graphOf(`[FEN "${fen}"]\n\n2. d4 d5 *\n\n${TWO_KNIGHTS}`);
    const d = variationDistinctions(graph);
    expect(d.get('c1')).toEqual({
      eco: null,
      firstMove: { number: '1.', move: 'd4', position: '' },
    });
    const named = renamed(graph, 'c1', { kind: 'eco', eco: 'B12' });
    expect(variationDistinctions(named).get('c1')?.eco).toBe('B12');
  });

  it('numbers a variation rooted with Black to move from Black', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const graph = graphOf(
      `[FEN "${fen}"]\n\n1... c6 2. d4 *\n\n[FEN "${fen}"]\n\n1... c6 2. Nc3 *`,
    );
    expect(variationDistinctions(graph).get('c2')).toEqual({
      eco: null,
      firstMove: { number: '2.', move: 'Nc3', position: '' },
    });
  });

  it('prefers the named line its main line reaches over the stored code (R-216)', () => {
    // The Open Catalan by transposition; a variation stored as E06 (its name
    // under the one-line-per-code table) now reaches E05.
    const graph = renamed(
      graphOf(
        '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O 6. O-O dxc4 *',
        'white',
      ),
      'c1',
      { kind: 'eco', eco: 'E06' },
    );
    expect(variationDistinctions(graph).get('c1')?.eco).toBe('E05');
  });

  it('classifies the main line of a header-named variation from the start', () => {
    const graph = renamed(
      renamed(graphOf(`${ADVANCE}\n\n${TWO_KNIGHTS}`), 'c1', {
        kind: 'header',
        name: 'Karo-Kann',
      }),
      'c2',
      { kind: 'custom', name: 'Mine' },
    );
    const d = variationDistinctions(graph);
    expect(d.get('c1')?.eco).toBe('B12');
    expect(d.get('c2')?.eco).toBe('B11');
  });

  it('gives an index-named variation whose line classifies nothing no ECO code', () => {
    // From a set-up position the line classifies nothing.
    const graph = graphOf(`${AFTER_E4_E5_TAG}\n\n2. a3 c5 *`);
    expect(graph.variations[0]?.nameSource.kind).toBe('index');
    expect(variationDistinctions(graph).get('c1')?.eco).toBeNull();
  });

  it('starts a single variation at its first move', () => {
    const d = variationDistinctions(graphOf(ADVANCE));
    expect(d.get('c1')).toEqual({
      eco: 'B12',
      firstMove: { number: '1.', move: 'e4', position: '' },
    });
  });

  it('writes the first move with its signs (R-268)', () => {
    const d = variationDistinctions(
      graphOf(`1. e4 c6 2. d4 d5 3. e5!? $14 Bf5 *\n\n${CLASSICAL}`),
    );
    expect(d.get('c1')?.firstMove).toEqual({
      number: '3.',
      move: 'e5!?',
      position: ' ⩲',
    });
  });

  it('gives a variation with no moves no first move', () => {
    const graph: RepertoireGraph = {
      side: 'white',
      variations: [
        {
          id: 'c1',
          rootKey: START_KEY,
          intro: null,
          nameSource: { kind: 'index', number: 1 },
        },
      ],
      moves: [],
    };
    expect(variationDistinctions(graph).get('c1')).toEqual({
      eco: null,
      firstMove: null,
    });
  });

  it('tells apart the coach fixture variations that share a title', () => {
    const graph = graphOf(KARO_KAN);
    const d = variationDistinctions(graph);
    expect(d.get('c1')).toEqual({
      eco: 'B12',
      firstMove: { number: '3.', move: 'e5', position: '' },
    });
    expect(d.get('c5')).toEqual({
      eco: 'B11',
      firstMove: { number: '2.', move: 'Nc3', position: '' },
    });
  });
});
