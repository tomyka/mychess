import {
  chapterTree,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../../test/fixtures/repertoires';
import {
  lineCount,
  lineTokens,
  runHolds,
  stretchesOf,
  type Token,
} from './move-rows';

/** A token's SAN, or its variations as "(...)" blocks. */
const tokenText = (token: Token): string =>
  token.kind === 'move'
    ? token.move.san
    : token.blocks
        .map((block) => `(${block.map(tokenText).join(' ')})`)
        .join(' ');

const tokensOf = (graph: RepertoireGraph): Token[] =>
  lineTokens(chapterTree(graph, 'c1'), 0, []);

/** The variation blocks of the run at `index` in `tokens`. */
function runAt(tokens: readonly Token[], index: number): readonly Token[][] {
  const token = tokens[index];
  if (token?.kind !== 'variations')
    throw new Error(`no run at ${String(index)}`);
  return token.blocks;
}

/** The moves of a token path, written as SANs. */
const sans = (path: readonly RepertoireMove[]): string[] =>
  path.map((m) => m.san);

/** The moves to `line`'s last SAN, following the tokens' paths. */
function pathTo(
  graph: RepertoireGraph,
  line: readonly string[],
): RepertoireMove[] {
  const found = (tokens: readonly Token[]): RepertoireMove[] | undefined => {
    for (const token of tokens) {
      if (token.kind === 'move') {
        if (sans(token.path).join(' ') === line.join(' '))
          return [...token.path];
      } else {
        for (const block of token.blocks) {
          const inner = found(block);
          if (inner !== undefined) return inner;
        }
      }
    }
    return undefined;
  };
  const path = found(tokensOf(graph));
  if (path === undefined) throw new Error(`no line ${line.join(' ')}`);
  return path;
}

/** A White repertoire with a three-line run nested inside the 1... c5 variation. */
const NESTED =
  '1. e4 e5 (1... c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 (3... e6)) (2... e6) 3. d4) 2. Nf3 *';

describe('lineTokens', () => {
  it('writes the main line with its variations after the move they answer', () => {
    expect(tokensOf(graphOf(LONDON)).map(tokenText)).toEqual([
      'd4',
      'd5',
      'Bf4',
      'Nf6',
      'e3',
      'e6',
      '(c5 c3)',
      'Nf3',
    ]);
  });

  it('numbers Black’s move after variations and at the start of a block', () => {
    const tokens = tokensOf(graphOf(TAIMANOV, 'black'));
    const numberedBlack = tokens.flatMap((token) =>
      token.kind === 'move' && token.ply % 2 === 1 && token.numbered
        ? [token.move.san]
        : [],
    );
    expect(numberedBlack).toEqual(['a6']);
    const run = runAt(tokens, 11);
    expect(run.map((block) => block.map(tokenText).join(' '))).toEqual([
      'Be2 a6 O-O (Be3 Nf6) Nf6',
      'g3 a6',
    ]);
    expect(
      run.map((block) => block[0]?.kind === 'move' && block[0].numbered),
    ).toEqual([true, true]);
  });

  it('marks the move of a variation that transposes into the main line', () => {
    // 1... e6 2. c4 d5 reaches the main line's position after 2. c4 e6.
    const graph = graphOf('1. d4 d5 (1... e6 2. c4 d5) 2. c4 e6 3. Nc3 *');
    const [variation] = runAt(tokensOf(graph), 2);
    expect(
      variation?.map((token) => token.kind === 'move' && token.transposes),
    ).toEqual([false, false, true]);
  });

  it('has no tokens for an empty chapter', () => {
    expect(lineTokens([], 0, [])).toEqual([]);
  });
});

describe('lineCount', () => {
  it('counts each block of a run as a line', () => {
    const tokens = tokensOf(graphOf('1. e4 e5 (1... c5) (1... e6) 2. Nf3 *'));
    expect(lineCount(runAt(tokens, 2))).toBe(2);
  });

  it('counts the lines nested inside the blocks too', () => {
    const tokens = tokensOf(graphOf(TAIMANOV, 'black'));
    expect(lineCount(runAt(tokens, 11))).toBe(3);
  });

  it('counts a nested run by its leaves', () => {
    const [c5] = runAt(tokensOf(graphOf(NESTED)), 2);
    expect(lineCount(runAt(c5 ?? [], 3))).toBe(3);
  });

  it('has no lines in an empty run', () => {
    expect(lineCount([])).toBe(0);
  });
});

describe('runHolds', () => {
  const graph = graphOf(NESTED);
  const [c5] = runAt(tokensOf(graph), 2);
  const nested = runAt(c5 ?? [], 3);

  it('holds a path to a block’s first move', () => {
    expect(runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3', 'e6']))).toBe(
      true,
    );
  });

  it('holds a path that goes on inside a block, nested deeper too', () => {
    expect(
      runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3', 'Nc6', 'd4'])),
    ).toBe(true);
    expect(
      runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'e6'])),
    ).toBe(true);
  });

  it('does not hold the moves before the run or the line it branches from', () => {
    expect(runHolds(nested, pathTo(graph, ['e4', 'c5']))).toBe(false);
    expect(runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3']))).toBe(false);
    // The main line's move of the same SAN is another move.
    expect(runHolds(nested, pathTo(graph, ['e4', 'e5', 'Nf3']))).toBe(false);
    expect(runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3', 'd6']))).toBe(
      false,
    );
    expect(
      runHolds(nested, pathTo(graph, ['e4', 'c5', 'Nf3', 'd6', 'd4'])),
    ).toBe(false);
    expect(runHolds(nested, [])).toBe(false);
  });
});

describe('stretchesOf', () => {
  /** A stretch as its SANs, a run as "(...)" blocks. */
  const stretchText = (graph: RepertoireGraph): string[] =>
    stretchesOf(tokensOf(graph)).map((stretch) =>
      stretch.kind === 'line'
        ? stretch.moves.map((move) => move.move.san).join(' ')
        : tokenText(stretch),
    );

  it('writes the main line as one stretch when nothing branches off', () => {
    expect(stretchText(graphOf('1. e4 c5 2. Nf3 e6 *'))).toEqual([
      'e4 c5 Nf3 e6',
    ]);
  });

  it('breaks the main line at each run of variations', () => {
    expect(stretchText(graphOf(TAIMANOV, 'black'))).toEqual([
      'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3',
      '(Be2 a6 O-O (Be3 Nf6) Nf6) (g3 a6)',
      'a6 Qd2 Nf6',
    ]);
  });

  it('has no stretches for an empty chapter', () => {
    expect(stretchesOf([])).toEqual([]);
  });
});
