import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { moveKey, type RepertoireGraph, type Side } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import { playerKeysOf, variationKeysOf, scopeKeys } from './scope';
import { trackedIn } from './training';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}
const keyOf = (g: RepertoireGraph, san: string): string => {
  const m = g.moves.find((x) => x.san === san);
  if (m === undefined) throw new Error(san);
  return moveKey(m.from, m.san);
};

const white = graph('1. e4 e5 2. Nf3 Nc6 *', 'white');
const other = graph('1. d4 d5 2. c4 *', 'white');

describe('trackedIn', () => {
  it('keeps the tracked keys that are player moves of the graph, in order', () => {
    const tracked = [
      keyOf(other, 'd4'),
      keyOf(white, 'Nf3'),
      keyOf(other, 'c4'),
      keyOf(white, 'e4'),
    ];
    expect(trackedIn(white, tracked)).toEqual([
      keyOf(white, 'Nf3'),
      keyOf(white, 'e4'),
    ]);
  });
  it('reads a set of tracked keys in its order', () => {
    const tracked = new Set([keyOf(white, 'Nf3'), keyOf(white, 'e4')]);
    expect(trackedIn(white, tracked)).toEqual([
      keyOf(white, 'Nf3'),
      keyOf(white, 'e4'),
    ]);
  });
  it('leaves out the opponent’s moves of the graph', () => {
    expect(trackedIn(white, [keyOf(white, 'e5'), keyOf(white, 'e4')])).toEqual([
      keyOf(white, 'e4'),
    ]);
  });
  it('is empty with nothing tracked, or nothing of the graph', () => {
    expect(trackedIn(white, [])).toEqual([]);
    expect(trackedIn(white, [keyOf(other, 'd4')])).toEqual([]);
  });
});

describe('variationKeysOf', () => {
  const twoLines = graph(
    '1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *',
    'white',
  );
  const twoLinesVariation = twoLines.variations[0]?.id ?? '';
  const sanOf = (keys: readonly string[]): (string | undefined)[] =>
    keys.map((key) => key.split('|')[1]);

  it("gives a variation's own moves, in line order", () => {
    const walk = variationWalks(twoLines)(twoLinesVariation);
    expect(sanOf(variationKeysOf(twoLines, walk))).toEqual([
      'e4',
      'Nf3',
      'Bc4',
      'd4',
    ]);
  });
  it('gives each move once across a transposition', () => {
    const transposing = graph(
      '1. d4 Nf6 (1... e6 2. c4 Nf6 3. Nc3) 2. c4 e6 3. Nc3 *',
      'white',
    );
    const id = transposing.variations[0]?.id ?? '';
    const keys = variationKeysOf(transposing, variationWalks(transposing)(id));
    expect(sanOf(keys)).toEqual(['d4', 'c4', 'Nc3', 'c4']);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('gives nothing for a variation the graph does not hold', () => {
    expect(variationKeysOf(twoLines, variationWalks(twoLines)('nope'))).toEqual(
      [],
    );
  });
  it("is what scopeKeys gives for the variation's scope", () => {
    expect(
      scopeKeys({
        kind: 'variation',
        graph: twoLines,
        variationId: twoLinesVariation,
      }),
    ).toEqual(
      variationKeysOf(twoLines, variationWalks(twoLines)(twoLinesVariation)),
    );
  });
});

describe('scopeKeys', () => {
  it('gives the given keys once each', () => {
    expect(scopeKeys({ kind: 'moves', keys: ['a', 'b', 'a'] })).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('playerKeysOf', () => {
  it("gives the player's own moves, each once, in order", () => {
    const [e4] = white.moves;
    if (e4 === undefined) throw new Error('e4');
    expect(playerKeysOf(white, [...white.moves, e4])).toEqual([
      keyOf(white, 'e4'),
      keyOf(white, 'Nf3'),
    ]);
  });
  it("gives the black player's own moves for a black graph", () => {
    const black = graph('1. e4 e5 2. Nf3 Nc6 *', 'black');
    expect(playerKeysOf(black, black.moves)).toEqual([
      keyOf(black, 'e5'),
      keyOf(black, 'Nc6'),
    ]);
  });
  it('gives nothing for no moves', () => {
    expect(playerKeysOf(white, [])).toEqual([]);
  });
});
