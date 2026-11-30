import { chapterTree, type RepertoireGraph } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../../test/fixtures/repertoires';
import { lineTokens, type Token } from './move-rows';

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
