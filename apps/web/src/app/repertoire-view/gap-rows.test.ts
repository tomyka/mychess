import { positionKey, type RepertoireGraph } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON } from '../../../test/fixtures/repertoires';
import { gapRows, shownGapCount } from './gap-rows';

const GRAPH = graphOf(LONDON);

/** After 1. d4: the London answers 1... d5 and 1... Nf6. */
const AFTER_D4 = positionKey(
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
);
/** After 1. d4 d5 2. Bf4: the London answers 2... Nf6. */
const AFTER_BF4 = positionKey(
  'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq - 1 2',
);

const gap = (fromKey: string, san: string, games = 1) => ({
  fromKey,
  san,
  games,
  lastGameId: `g-${san}`,
});

describe('gapRows', () => {
  it('writes each gap as the line to its position and the opponent move numbered on, in order', () => {
    const rows = gapRows(GRAPH, [gap(AFTER_BF4, 'c5', 3), gap(AFTER_D4, 'f5')]);
    expect(rows.map(({ line, move }) => [line, move])).toEqual([
      ['1. d4 d5 2. Bf4', '2... c5'],
      ['1. d4', '1... f5'],
    ]);
    expect(rows.map((row) => row.gap.games)).toEqual([3, 1]);
  });

  it('leaves out a gap no own line reaches any more', () => {
    const edited: RepertoireGraph = { ...GRAPH, moves: [], variations: [] };
    expect(gapRows(edited, [gap(AFTER_D4, 'f5')])).toEqual([]);
  });

  it('is empty without gaps', () => {
    expect(gapRows(GRAPH, [])).toEqual([]);
  });
});

describe('shownGapCount (#520)', () => {
  it('counts the gaps the list shows, leaving out one no own line reaches', () => {
    const gaps = [
      gap(AFTER_D4, 'f5'),
      gap(AFTER_BF4, 'c5'),
      gap('nowhere', 'e5'),
    ];
    expect(shownGapCount(GRAPH, gaps)).toBe(gapRows(GRAPH, gaps).length);
    expect(shownGapCount(GRAPH, gaps)).toBe(2);
  });

  it('is 0 once no line reaches any gap', () => {
    const edited: RepertoireGraph = { ...GRAPH, moves: [], variations: [] };
    expect(shownGapCount(edited, [gap(AFTER_D4, 'f5')])).toBe(0);
  });
});
