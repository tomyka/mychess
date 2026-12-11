import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { moveKey, type RepertoireGraph } from '../repertoire/graph';
import { linesTo } from './line-to';

/** The line to one move, as linesTo gives it. */
const lineTo = (graphOf: RepertoireGraph, key: string) =>
  linesTo(graphOf).get(key);

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const g = graph('1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *');
const sans = (line: ReturnType<typeof lineTo>) => line?.moves.map((m) => m.san);
const keyIn = (graphOf: RepertoireGraph, san: string) => {
  const m = graphOf.moves.find((x) => x.san === san);
  if (m === undefined) throw new Error(san);
  return moveKey(m.from, m.san);
};
const keyOf = (san: string) => keyIn(g, san);

describe('linesTo, one move', () => {
  it('gives the moves before the move, the move last', () => {
    expect(sans(lineTo(g, keyOf('Bc4')))).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
    ]);
  });
  it('follows the branch the move is on', () => {
    expect(sans(lineTo(g, keyOf('d4')))).toEqual([
      'e4',
      'e5',
      'Nf3',
      'd6',
      'd4',
    ]);
  });
  it('names the variation and its root', () => {
    const line = lineTo(g, keyOf('e4'));
    expect(line?.variationId).toBe(g.variations[0]?.id);
    expect(line?.rootKey).toBe(g.variations[0]?.rootKey);
    expect(sans(line)).toEqual(['e4']);
  });
  it('is undefined for a key the graph does not hold', () => {
    expect(lineTo(g, 'nowhere|e4')).toBeUndefined();
  });
  it('after a transposition gives the path the walk took first', () => {
    const t = graph('1. e4 e5 (1... Nc6 2. Nf3 e5) 2. Nf3 Nc6 3. Bc4 *');
    expect(sans(lineTo(t, keyIn(t, 'Bc4')))).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
    ]);
  });
  it('finds a move only the second variation holds in that variation', () => {
    // One player move per position: the variations branch on the opponent's move.
    const two = graph('1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nc3 *');
    const second = two.variations[1];
    expect(second).toBeDefined();
    const line = lineTo(two, keyIn(two, 'Nc3'));
    expect(line?.variationId).toBe(second?.id);
    expect(line?.rootKey).toBe(second?.rootKey);
    expect(sans(line)).toEqual(['e4', 'c5', 'Nc3']);
  });
});

describe('linesTo', () => {
  it('holds the line to every move of the graph, each ending with its move', () => {
    const two = graph('1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nc3 *');
    const all = linesTo(two);
    const keys = two.moves.map((m) => moveKey(m.from, m.san));
    expect([...all.keys()].sort()).toEqual([...keys].sort());
    for (const key of keys) {
      const last = all.get(key)?.moves.at(-1);
      expect(last && moveKey(last.from, last.san)).toBe(key);
    }
  });
  it('puts a move both variations hold in the first variation', () => {
    const two = graph('1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nc3 *');
    expect(linesTo(two).get(keyIn(two, 'e4'))?.variationId).toBe(
      two.variations[0]?.id,
    );
  });
});
