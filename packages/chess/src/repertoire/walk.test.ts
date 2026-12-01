import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { positionKey } from '../position-key';
import { moveKey, type RepertoireGraph, type RepertoireMove } from './graph';
import {
  variationChildren,
  variationPlies,
  variationTree,
  variationWalks,
  lines,
  mainLine,
  type WalkedMove,
} from './walk';

const START = positionKey(
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
);
const AFTER_E4 = positionKey(
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
);
const AFTER_E5 = positionKey(
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
);
const AFTER_C5 = positionKey(
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
);
const AFTER_NF3 = positionKey(
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
);

const move = (
  from: string,
  to: string,
  san: string,
  variations: readonly string[] = ['c1'],
): RepertoireMove => ({
  from,
  to,
  san,
  uci: '',
  arrows: [],
  circles: [],
  comment: null,
  nags: [],
  variations,
});

const variation = (id: string, rootKey: string) => ({
  id,
  rootKey,
  intro: null,
  nameSource: { kind: 'index', number: 1 } as const,
});

/** 1. e4 e5 (1... c5) 2. Nf3, in insertion order e4, e5, c5, Nf3. */
const italian: RepertoireGraph = {
  side: 'white',
  variations: [variation('c1', START)],
  moves: [
    move(START, AFTER_E4, 'e4'),
    move(AFTER_E4, AFTER_E5, 'e5'),
    move(AFTER_E4, AFTER_C5, 'c5'),
    move(AFTER_E5, AFTER_NF3, 'Nf3'),
  ],
};

/**
 * A variation over abstract positions `p0`, `p1`, ...; `p0` is the root of
 * both variations. The walks never read a position key, so any edges will do.
 */
const synthetic = (
  edges: readonly (readonly [number, number, string])[],
  variationOfEdge: (index: number) => string = () => 'c1',
): RepertoireGraph => ({
  side: 'white',
  variations: [variation('c1', 'p0'), variation('c2', 'p0')],
  moves: edges.map(([from, to, san], i) =>
    move(`p${String(from)}`, `p${String(to)}`, san, [variationOfEdge(i)]),
  ),
});

/**
 * Two moves lead from each position to the next: 2^40 lines, which no walk
 * that enumerates them finishes on any machine, while a linear walk takes
 * milliseconds. Tests over it have a sanity timeout, not a time limit.
 */
const diamond = synthetic(
  Array.from({ length: 40 }, (_, i) => [
    [i, i + 1, `a${String(i)}`] as const,
    [i, i + 1, `b${String(i)}`] as const,
  ]).flat(),
);

const sans = (moves: readonly RepertoireMove[]) => moves.map((m) => m.san);
const sansOfLines = (all: readonly (readonly RepertoireMove[])[]) =>
  all.map(sans);

/** A walk tree as nested SANs: `[san, next]`. */
type Shape = readonly [string, readonly Shape[]];
const shape = (walked: readonly WalkedMove[]): Shape[] =>
  walked.map((w) => [w.move.san, shape(w.next)]);

const flatten = (walked: readonly WalkedMove[]): RepertoireMove[] =>
  walked.flatMap((w) => [w.move, ...flatten(w.next)]);

const walkOf = (graph: RepertoireGraph, variationId = 'c1') =>
  variationWalks(graph)(variationId);

describe('lines', () => {
  it('enumerates every start-to-leaf line, children in insertion order', () => {
    expect(sansOfLines(lines(italian, 'c1'))).toEqual([
      ['e4', 'e5', 'Nf3'],
      ['e4', 'c5'],
    ]);
  });

  it('has no lines for an unknown variation or a variation without moves', () => {
    expect(lines(italian, 'nope')).toEqual([]);
    expect(lines(synthetic([[0, 1, 'x']]), 'c2')).toEqual([]);
  });

  it('leaves out the moves of other variations', () => {
    const g = synthetic(
      [
        [0, 1, 'x'],
        [0, 2, 'y'],
        [2, 3, 'z'],
      ],
      (i) => (i === 2 ? 'c2' : 'c1'),
    );
    expect(sansOfLines(lines(g, 'c1'))).toEqual([['x'], ['y']]);
  });

  it('ends a line with the move that returns to a position already on it', () => {
    const g = synthetic([
      [0, 1, 'x'],
      [1, 0, 'back'],
      [1, 2, 'y'],
    ]);
    expect(sansOfLines(lines(g, 'c1'))).toEqual([
      ['x', 'back'],
      ['x', 'y'],
    ]);
  });

  it('walks each move order of a transposition as its own line', () => {
    const g = synthetic([
      [0, 1, 'a'],
      [0, 1, 'b'],
      [1, 2, 'c'],
    ]);
    expect(sansOfLines(lines(g, 'c1'))).toEqual([
      ['a', 'c'],
      ['b', 'c'],
    ]);
  });
});

describe('mainLine', () => {
  it('takes the first-inserted child at each position', () => {
    expect(sans(mainLine(italian, 'c1'))).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('is empty for an unknown variation or a variation without moves', () => {
    expect(mainLine(italian, 'nope')).toEqual([]);
    expect(mainLine(synthetic([[0, 1, 'x']]), 'c2')).toEqual([]);
  });

  it('walks a heavily transposing variation without enumerating its lines', () => {
    expect(sans(mainLine(diamond, 'c1'))).toEqual(
      Array.from({ length: 40 }, (_, i) => `a${String(i)}`),
    );
  }, 60_000);

  it('skips a child of another variation', () => {
    const g = synthetic(
      [
        [0, 1, 'x'],
        [0, 2, 'y'],
        [2, 3, 'z'],
      ],
      (i) => (i === 0 ? 'c2' : 'c1'),
    );
    expect(sans(mainLine(g, 'c1'))).toEqual(['y', 'z']);
  });

  it('ends with a first child that returns onto the line', () => {
    const g = synthetic([
      [0, 2, 'y'],
      [2, 0, 'back'],
      [2, 3, 'z'],
    ]);
    expect(sans(mainLine(g, 'c1'))).toEqual(['y', 'back']);
  });
});

describe('the walk that takes each move once', () => {
  it('is depth first, children in insertion order', () => {
    const walk = walkOf(italian);
    expect(sans(walk.moves())).toEqual(['e4', 'e5', 'Nf3', 'c5']);
    expect(shape(walk.tree())).toEqual([
      [
        'e4',
        [
          ['e5', [['Nf3', []]]],
          ['c5', []],
        ],
      ],
    ]);
  });

  it('gives a move into a position already walked no continuation', () => {
    const g = synthetic([
      [0, 1, 'a'],
      [0, 1, 'b'],
      [1, 2, 'c'],
    ]);
    expect(shape(walkOf(g).tree())).toEqual([
      ['a', [['c', []]]],
      ['b', []],
    ]);
    expect(sans(walkOf(g).moves())).toEqual(['a', 'c', 'b']);
  });

  it('keeps a move back onto the path, without continuing from it', () => {
    const g = synthetic([
      [0, 1, 'x'],
      [1, 0, 'back'],
    ]);
    expect(shape(walkOf(g).tree())).toEqual([['x', [['back', []]]]]);
  });

  it('is empty for an unknown variation', () => {
    expect(walkOf(italian, 'nope').moves()).toEqual([]);
    expect(walkOf(italian, 'nope').tree()).toEqual([]);
    expect(walkOf(italian, 'nope').paths()).toEqual([]);
  });

  it('paths gives every root-to-leaf path of the tree, depth first', () => {
    expect(sansOfLines(walkOf(italian).paths())).toEqual([
      ['e4', 'e5', 'Nf3'],
      ['e4', 'c5'],
    ]);
  });

  it('paths ends a path at a move into a position already walked', () => {
    const g = synthetic([
      [0, 1, 'a'],
      [0, 1, 'b'],
      [1, 2, 'c'],
    ]);
    expect(sansOfLines(walkOf(g).paths())).toEqual([['a', 'c'], ['b']]);
  });

  it('takes a heavily transposing variation in its size, not its lines', () => {
    const walk = walkOf(diamond);
    expect(walk.moves()).toHaveLength(80);
    expect(flatten(walk.tree())).toHaveLength(80);
    expect(walk.paths()).toHaveLength(41);
  }, 60_000);
});

/** The variation's moves its root reaches, found breadth first. */
function reachable(graph: RepertoireGraph, variationId: string): Set<string> {
  const moves = graph.moves.filter((m) => m.variations.includes(variationId));
  const seen = new Set(['p0']);
  const out = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const m of moves) {
      if (seen.has(m.from) && !out.has(m.san)) {
        out.add(m.san);
        seen.add(m.to);
        grew = true;
      }
    }
  }
  return out;
}

/** Whether a line repeats no position, but for its last move landing on it. */
function endsRightly(graph: RepertoireGraph, line: readonly RepertoireMove[]) {
  const positions = ['p0', ...line.map((m) => m.to)];
  const last = line.at(-1);
  if (last === undefined) return false;
  const repeated = positions.slice(0, -1).includes(last.to);
  const leaf = !graph.moves.some(
    (m) =>
      m.from === last.to &&
      m.variations.some((c) => last.variations.includes(c)),
  );
  return (
    new Set(positions.slice(0, -1)).size === positions.length - 1 &&
    (repeated || leaf)
  );
}

describe('the walks agree on random small graphs', () => {
  const edge = fc.tuple(fc.nat(5), fc.nat(5), fc.boolean());
  const graphs = fc.array(edge, { maxLength: 12 }).map((raw) =>
    synthetic(
      raw.map(([from, to], i) => [from, to, `m${String(i)}`] as const),
      (i) => (raw[i]?.[2] === true ? 'c2' : 'c1'),
    ),
  );
  /** Asserts `check` for both variations of random graphs; throws on a counterexample. */
  const forBoth =
    (check: (g: RepertoireGraph, id: string) => boolean) => (): void => {
      fc.assert(
        fc.property(graphs, (g) => ['c1', 'c2'].every((id) => check(g, id))),
      );
    };

  it('the main line is the first line', () => {
    expect(
      forBoth(
        (g, id) =>
          JSON.stringify(mainLine(g, id)) ===
          JSON.stringify(lines(g, id)[0] ?? []),
      ),
    ).not.toThrow();
  });

  it('takes every move the root reaches exactly once, in tree order', () => {
    expect(
      forBoth((g, id) => {
        const walk = walkOf(g, id);
        const moves = sans(walk.moves());
        return (
          JSON.stringify(moves) ===
            JSON.stringify(sans(flatten(walk.tree()))) &&
          new Set(moves).size === moves.length &&
          JSON.stringify([...moves].sort()) ===
            JSON.stringify([...reachable(g, id)].sort())
        );
      }),
    ).not.toThrow();
  });

  it('the paths are the tree, each tree move once per path through it', () => {
    /** The tree's root-to-leaf paths, recursively, as the reference. */
    const treePaths = (walked: readonly WalkedMove[]): string[][] =>
      walked.flatMap((w) =>
        w.next.length === 0
          ? [[w.move.san]]
          : treePaths(w.next).map((rest) => [w.move.san, ...rest]),
      );
    expect(
      forBoth((g, id) => {
        const walk = walkOf(g, id);
        return (
          JSON.stringify(sansOfLines(walk.paths())) ===
          JSON.stringify(treePaths(walk.tree()))
        );
      }),
    ).not.toThrow();
  });

  it('the lines cover every move the variation reaches, and only those', () => {
    expect(
      forBoth((g, id) => {
        const inLines = new Set(sans(lines(g, id).flat()));
        return (
          JSON.stringify([...inLines].sort()) ===
          JSON.stringify([...reachable(g, id)].sort())
        );
      }),
    ).not.toThrow();
  });

  it('each line ends at a leaf or on a move back onto it', () => {
    expect(
      forBoth((g, id) => lines(g, id).every((line) => endsRightly(g, line))),
    ).not.toThrow();
  });
});

describe('variationPlies', () => {
  const entries = (plies: ReadonlyMap<string, number>) =>
    [...plies].map(([key, ply]) => [key.split('|')[1], ply]);

  it('numbers each move by its depth in the variation tree, keyed by move key', () => {
    const plies = variationPlies(italian, 'c1');
    expect(plies.get(moveKey(START, 'e4'))).toBe(0);
    expect(plies.get(moveKey(AFTER_E4, 'e5'))).toBe(1);
    expect(plies.get(moveKey(AFTER_E4, 'c5'))).toBe(1);
    expect(plies.get(moveKey(AFTER_E5, 'Nf3'))).toBe(2);
    expect(plies.size).toBe(4);
  });

  it('numbers a move after a transposition by the first path the walk takes, not the shortest', () => {
    // p0 -a-> p1 -b-> p2 -c-> p3 -e-> p4, and the shortcut p0 -d-> p3
    // inserted later: breadth first numbers e at ply 1, the move list at 3.
    const g = synthetic([
      [0, 1, 'a'],
      [1, 2, 'b'],
      [2, 3, 'c'],
      [0, 3, 'd'],
      [3, 4, 'e'],
    ]);
    expect(entries(variationPlies(g, 'c1'))).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
      ['e', 3],
      ['d', 0],
    ]);
  });

  it('gives a move into a position already walked its own depth', () => {
    const g = synthetic([
      [0, 1, 'a'],
      [0, 1, 'b'],
      [1, 2, 'c'],
    ]);
    expect(entries(variationPlies(g, 'c1'))).toEqual([
      ['a', 0],
      ['c', 1],
      ['b', 0],
    ]);
  });

  it('leaves out other variations and is empty for an unknown variation', () => {
    const g = synthetic(
      [
        [0, 1, 'x'],
        [1, 2, 'y'],
      ],
      (i) => (i === 1 ? 'c2' : 'c1'),
    );
    expect(entries(variationPlies(g, 'c1'))).toEqual([['x', 0]]);
    expect(variationPlies(italian, 'nope').size).toBe(0);
  });

  it('agrees with the variation tree on random small graphs', () => {
    const depths = (
      walked: readonly WalkedMove[],
      ply: number,
    ): [string, number][] =>
      walked.flatMap((w): [string, number][] => [
        [moveKey(w.move.from, w.move.san), ply],
        ...depths(w.next, ply + 1),
      ]);
    const edge = fc.tuple(fc.nat(5), fc.nat(5));
    fc.assert(
      fc.property(fc.array(edge, { maxLength: 12 }), (raw) => {
        const g = synthetic(
          raw.map(([from, to], i) => [from, to, `m${String(i)}`] as const),
        );
        expect([...variationPlies(g, 'c1')]).toEqual(
          depths(variationTree(g, 'c1'), 0),
        );
      }),
    );
  });

  it('takes a heavily transposing variation in its size', () => {
    expect(variationPlies(diamond, 'c1').get(moveKey('p39', 'b39'))).toBe(39);
  }, 60_000);
});

describe('variationTree and variationChildren', () => {
  it('variationTree is the walk that takes each move once', () => {
    expect(shape(variationTree(italian, 'c1'))).toEqual([
      [
        'e4',
        [
          ['e5', [['Nf3', []]]],
          ['c5', []],
        ],
      ],
    ]);
    expect(variationTree(italian, 'c9')).toEqual([]);
  });

  it('variationChildren gives a variation its moves from a position, in insertion order', () => {
    const g = synthetic(
      [
        [0, 1, 'a'],
        [0, 2, 'b'],
        [0, 3, 'c'],
      ],
      (i) => (i === 1 ? 'c2' : 'c1'),
    );
    const children = variationChildren(g);
    expect(sans(children('c1')('p0'))).toEqual(['a', 'c']);
    expect(sans(children('c2')('p0'))).toEqual(['b']);
    expect(children('c9')('p0')).toEqual([]);
    expect(children('c1')('p1')).toEqual([]);
  });
});

describe('a walked move that transposes (#331)', () => {
  /** The walk's moves with their `transposes`, as `san:flag`, depth first. */
  const flags = (walked: readonly WalkedMove[]): string[] =>
    walked.flatMap((w) => [
      `${w.move.san}:${String(w.transposes)}`,
      ...flags(w.next),
    ]);

  it('marks a move whose line goes on elsewhere in the variation, not a plain leaf', () => {
    const r = importPgn(
      '1. d4 d5 (1... e6 2. c4 d5) 2. c4 e6 3. Nc3 *',
      'white',
    );
    if (!r.ok) throw new Error(r.refusal.reason);
    expect(
      flags(walkOf(r.value.graph, r.value.graph.variations[0]?.id).tree()),
    ).toEqual([
      'd4:false',
      'd5:false',
      'c4:false',
      'e6:false',
      'Nc3:false',
      'e6:false',
      'c4:false',
      'd5:true',
    ]);
  });

  it('marks a move into a walked position only if the variation moves on from it', () => {
    const g = synthetic([
      [0, 1, 'a'],
      [0, 1, 'b'],
      [1, 2, 'c'],
      [0, 3, 'd'],
      [0, 3, 'e'],
    ]);
    expect(flags(walkOf(g).tree())).toEqual([
      'a:false',
      'c:false',
      'b:true',
      'd:false',
      'e:false',
    ]);
  });

  it('counts only the moves of this variation from the position', () => {
    const g = synthetic(
      [
        [0, 1, 'a'],
        [0, 1, 'b'],
        [1, 2, 'c'],
      ],
      (i) => (i === 2 ? 'c2' : 'c1'),
    );
    expect(flags(walkOf(g).tree())).toEqual(['a:false', 'b:false']);
  });
});
