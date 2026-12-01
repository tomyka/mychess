import { describe, expect, it } from 'vitest';
import { imported, must, AFTER_E4_E5_TAG } from '../pgn/test-support';
import { START_KEY } from '../position-key';
import type { Variation, RepertoireGraph, RepertoireMove } from './graph';
import { classifyKeys, ecoName } from '../openings/classify';
import { openingOnPath, pathKeys } from '../openings/path-opening';
import {
  variationOpening,
  namedByMoves,
  namedPositions,
  renamedByMoves,
  taxonomyNamed,
  taxonomyNames,
} from './naming';

const graphOf = (text: string): RepertoireGraph => imported(text).graph;
const variation = (nameSource: Variation['nameSource']): Variation => ({
  id: 'c1',
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

describe('taxonomyNamed (R-63)', () => {
  const line = graphOf('1. e4 e5 2. Nf3 *').moves;

  it('names a variation after the deepest opening of its main line', () => {
    expect(
      taxonomyNamed(variation({ kind: 'index', number: 4 }), line),
    ).toEqual(variation({ kind: 'eco', eco: 'C40' }));
  });

  it('leaves a variation whose line matches no opening as it was', () => {
    const numbered = variation({ kind: 'index', number: 4 });
    expect(taxonomyNamed(numbered, [])).toBe(numbered);
  });
});

describe('namedByMoves (R-104)', () => {
  const others = [
    { ...variation({ kind: 'index', number: 6 }), id: 'c2' },
    { ...variation({ kind: 'custom', name: 'x' }), id: 'c3' },
  ];

  it('counts the other variations, not the variation itself', () => {
    const lost = variation({ kind: 'eco', eco: 'B00' });
    const named = [
      { ...variation({ kind: 'custom', name: 'a' }), id: 'c2' },
      { ...variation({ kind: 'custom', name: 'b' }), id: 'c3' },
    ];
    expect(namedByMoves(lost, [], [lost, ...named]).nameSource).toEqual({
      kind: 'index',
      number: 3,
    });
  });

  it('numbers a variation that lost its opening past the other variations', () => {
    expect(
      namedByMoves(variation({ kind: 'eco', eco: 'B00' }), [], others),
    ).toEqual(variation({ kind: 'index', number: 7 }));
  });

  it('keeps the number of a variation still too short to classify', () => {
    const numbered = variation({ kind: 'index', number: 2 });
    expect(namedByMoves(numbered, [], others)).toBe(numbered);
  });
});

describe('renamedByMoves', () => {
  it('returns the same graph for an unknown variation or an unchanged name', () => {
    // From a set-up position the variation is not classified and keeps its number.
    const g = graphOf(`${AFTER_E4_E5_TAG}\n\n2. a3 *`);
    expect(g.variations[0]?.nameSource).toEqual({ kind: 'index', number: 1 });
    expect(renamedByMoves(g, 'c9')).toBe(g);
    expect(renamedByMoves(g, 'c1')).toBe(g);
  });

  it('renames the variation by its moves and keeps the rest', () => {
    const g = graphOf('1. e4 *');
    const numbered: RepertoireGraph = {
      ...g,
      variations: [variation({ kind: 'index', number: 1 })],
    };
    const renamed = renamedByMoves(numbered, 'c1');
    expect(must(renamed.variations[0]).nameSource).toEqual({
      kind: 'eco',
      eco: 'B00',
    });
    expect(renamed.moves).toBe(numbered.moves);
  });
});

describe('taxonomyNamed keeps an unchanged name', () => {
  it('returns the same variation when its code is unchanged', () => {
    const line = graphOf('1. e4 e5 2. Nf3 *').moves;
    const named = variation({ kind: 'eco', eco: 'C40' });
    expect(taxonomyNamed(named, line)).toBe(named);
  });

  it('keeps an unchanged taxonomy name when the moves change (R-104)', () => {
    const line = graphOf('1. e4 e5 2. Nf3 *').moves;
    const named = variation({ kind: 'eco', eco: 'C40' });
    expect(namedByMoves(named, line, [named])).toBe(named);
  });

  it('returns the same graph for an unchanged taxonomy name', () => {
    const g = graphOf('1. e4 e5 2. Nf3 *');
    expect(g.variations[0]?.nameSource).toEqual({ kind: 'eco', eco: 'C40' });
    expect(renamedByMoves(g, 'c1')).toBe(g);
  });
});

describe('variationOpening (R-216)', () => {
  it('reads the named line from the main line, transpositions included', () => {
    const g = graphOf(
      '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O 6. O-O dxc4 *',
    );
    expect(variationOpening(must(g.variations[0]), g.moves)).toMatchObject({
      code: 'E05',
      name: 'Catalan Opening: Open Defense, Classical Line',
    });
  });

  it('is null for a variation not rooted at the standard start', () => {
    const g = graphOf(`${AFTER_E4_E5_TAG}\n\n2. Nf3 *`);
    expect(variationOpening(must(g.variations[0]), g.moves)).toBeNull();
  });

  it('is null for a variation without moves', () => {
    expect(
      variationOpening(variation({ kind: 'index', number: 1 }), []),
    ).toBeNull();
  });
});

describe('namedPositions (R-263, S3 decision 17)', () => {
  const g = graphOf(
    '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 (2... d6) 3. h4 h5 4. Rh3 Rh6 *',
  );
  const named = namedPositions(g);
  const keys = new Set(g.moves.flatMap((m) => [m.from, m.to]));

  it('names each of the graph’s positions the ECO table names, as the table does', () => {
    const expected = [...keys].flatMap((key) => {
      const entry = classifyKeys([key]);
      return entry === null
        ? []
        : [[key, { code: entry.code, name: entry.name }] as const];
    });
    expect(expected.length).toBeGreaterThan(3);
    expect(named).toEqual(Object.fromEntries(expected));
  });

  it('sends only the code and the name, nothing for an unnamed position', () => {
    for (const opening of Object.values(named))
      expect(Object.keys(opening).sort()).toEqual(['code', 'name']);
    expect(named[START_KEY]).toBeUndefined();
  });

  it('is empty for a graph without moves', () => {
    expect(
      namedPositions({ side: 'white', variations: [], moves: [] }),
    ).toEqual({});
  });
});

describe('openingOnPath over namedPositions (R-263)', () => {
  /** The path's opening from the graph's named positions, as the page finds it. */
  const opening = (graph: RepertoireGraph, path: readonly RepertoireMove[]) =>
    openingOnPath(path, namedPositions(graph));

  /** What `classifyKeys` finds over the same positions, as the page shows it. */
  const classified = (path: readonly RepertoireMove[]) => {
    const entry = classifyKeys(pathKeys(path));
    return entry === null ? null : { code: entry.code, name: entry.name };
  };

  it('names the current position after the deepest named position the path passes, transpositions included', () => {
    const g = graphOf(
      '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 Be7 5. Nf3 O-O 6. O-O dxc4 *',
    );
    expect(opening(g, g.moves)).toEqual({
      code: 'E05',
      name: 'Catalan Opening: Open Defense, Classical Line',
    });
    expect(opening(g, g.moves)).toEqual(classified(g.moves));
  });

  it('counts the current position, the last move’s end', () => {
    const g = graphOf('1. e4 e5 2. Nf3 *');
    expect(opening(g, g.moves)?.code).toBe('C40');
    expect(opening(g, g.moves.slice(0, 2))?.code).not.toBe('C40');
    expect(opening(g, g.moves.slice(0, 2))).toEqual(
      classified(g.moves.slice(0, 2)),
    );
  });

  it('keeps a name passed earlier on the path when later positions have none', () => {
    const g = graphOf('1. e4 e5 2. Nf3 Nc6 3. h4 h5 4. Rh3 Rh6 *');
    expect(opening(g, g.moves)).not.toBeNull();
    expect(opening(g, g.moves)).toEqual(opening(g, g.moves.slice(0, 4)));
    expect(opening(g, g.moves)).toEqual(classified(g.moves));
  });

  it('names a path from a variation not rooted at the standard start', () => {
    const g = graphOf(`${AFTER_E4_E5_TAG}\n\n2. Nf3 *`);
    expect(opening(g, g.moves)?.code).toBe('C40');
    expect(opening(g, g.moves)).toEqual(classified(g.moves));
  });

  it('is null at the root', () => {
    const g = graphOf('1. e4 e5 *');
    expect(opening(g, [])).toBeNull();
    expect(classified([])).toBeNull();
  });
});

describe('taxonomyNames (R-216)', () => {
  const withNameSource = (
    graph: RepertoireGraph,
    nameSource: Variation['nameSource'],
  ): RepertoireGraph => ({
    ...graph,
    variations: graph.variations.map((c) => ({ ...c, nameSource })),
  });

  it('names an ECO variation by the deepest named line of its main line', () => {
    const graph = graphOf('1. e4 c6 2. d4 d5 3. e5 Bf5 *');
    expect(graph.variations[0]?.nameSource).toEqual({
      kind: 'eco',
      eco: 'B12',
    });
    expect([...taxonomyNames(graph)]).toEqual([
      ['c1', 'Caro-Kann Defense: Advance Variation'],
    ]);
  });

  it('falls back to the stored code when the main line reaches no named line', () => {
    const graph = withNameSource(graphOf(`${AFTER_E4_E5_TAG}\n\n2. a3 c5 *`), {
      kind: 'eco',
      eco: 'B12',
    });
    expect([...taxonomyNames(graph)]).toEqual([['c1', ecoName('B12')]]);
    expect(ecoName('B12')).toBe('Caro-Kann Defense');
  });

  it('leaves custom, header and numbered variations out', () => {
    const graph = graphOf('1. e4 c6 *');
    for (const nameSource of [
      { kind: 'custom', name: 'Mine' },
      { kind: 'header', name: 'Event' },
      { kind: 'index', number: 1 },
    ] as const) {
      expect(taxonomyNames(withNameSource(graph, nameSource)).size).toBe(0);
    }
  });
});
