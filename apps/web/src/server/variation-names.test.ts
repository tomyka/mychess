// @vitest-environment node
import {
  ecoName,
  exportPgn,
  importPgn,
  START_KEY,
  type Variation,
  type VariationNameSource,
  type RepertoireGraph,
} from '@mychess/chess';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { LOCALE, MESSAGES } from '../i18n/catalogue';
import { plainVariationLabel } from '../lib/variation-label';
import {
  variationLabelOf,
  variationNamesOf,
  variationTitlesOf,
  plainVariationTitle,
} from './variation-names';

const variation = (id: string, nameSource: VariationNameSource): Variation => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const GRAPH: RepertoireGraph = {
  side: 'white',
  variations: [
    variation('c1', { kind: 'eco', eco: 'D02' }),
    variation('c2', { kind: 'custom', name: 'Mano Londonas' }),
    variation('c3', { kind: 'header', name: 'London vs KID' }),
    variation('c4', { kind: 'index', number: 4 }),
    variation('c5', { kind: 'eco', eco: 'B46' }),
    variation('c6', { kind: 'eco', eco: 'Z99' }),
  ],
  moves: [],
};

describe('plainVariationTitle', () => {
  it('names each kind of variation in English', () => {
    expect(GRAPH.variations.map(plainVariationTitle(GRAPH))).toEqual([
      ecoName('D02'),
      'Mano Londonas',
      'London vs KID',
      'Variation 4',
      ecoName('B46'),
      'Z99',
    ]);
  });

  it('is the browser’s plain title over the names the server sends', () => {
    const t = createTranslator({ locale: LOCALE, messages: MESSAGES });
    const browser = plainVariationLabel(
      (key, values) => t(key, values),
      variationNamesOf(GRAPH),
    );
    expect(GRAPH.variations.map(browser)).toEqual(
      GRAPH.variations.map(plainVariationTitle(GRAPH)),
    );
  });
});

describe('variationLabelOf', () => {
  it('tells apart variations by the named line each main line reaches (R-158, R-216)', () => {
    const imported = importPgn(
      '1. e4 c6 2. d4 d5 3. e5 Bf5 *\n\n1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 *',
      'black',
    );
    if (!imported.ok) throw new Error(imported.refusal.reason);
    const { graph } = imported.value;
    expect(graph.variations.map(variationLabelOf(graph))).toEqual([
      'Caro-Kann Defense: Advance Variation',
      'Caro-Kann Defense: Two Knights Attack, Mindeno Variation',
    ]);
  });

  it('keeps names no other variation shares plain, and a variation not in the graph', () => {
    const label = variationLabelOf(GRAPH);
    expect(GRAPH.variations.map(label)).toEqual(
      GRAPH.variations.map(plainVariationTitle(GRAPH)),
    );
    expect(label(variation('c9', { kind: 'index', number: 9 }))).toBe(
      'Variation 9',
    );
  });
});

describe('variationNamesOf', () => {
  it('names exactly the taxonomy-named variations, by id, by their stored code when no line is reached', () => {
    expect(variationNamesOf(GRAPH).taxonomyNames).toEqual({
      c1: ecoName('D02'),
      c5: ecoName('B46'),
      c6: 'Z99',
    });
  });

  it('is empty for a repertoire without variations', () => {
    expect(variationNamesOf({ ...GRAPH, variations: [] })).toEqual({
      taxonomyNames: {},
      distinctions: {},
    });
  });

  it('sends each variation’s distinction as a plain record (R-158)', () => {
    const imported = importPgn(
      '1. e4 c6 2. d4 d5 3. e5 Bf5 *\n\n1. e4 c6 2. Nc3 d5 3. Nf3 Bg4 *',
      'black',
    );
    if (!imported.ok) throw new Error(imported.refusal.reason);
    const names = variationNamesOf(imported.value.graph);
    expect(names.distinctions).toEqual({
      c1: { eco: 'B12', firstMove: { number: '2.', move: 'd4', position: '' } },
      c2: {
        eco: 'B11',
        firstMove: { number: '2.', move: 'Nc3', position: '' },
      },
    });
    expect(JSON.parse(JSON.stringify(names))).toEqual(names);
  });
});

describe('taxonomy names (R-216)', () => {
  const graphOf = (pgn: string): RepertoireGraph => {
    const imported = importPgn(`${pgn} *`, 'black');
    if (!imported.ok) throw new Error(imported.refusal.reason);
    return imported.value.graph;
  };
  const ADVANCE = 'Caro-Kann Defense: Advance Variation';

  it('names a variation by the deepest named line its main line reaches', () => {
    const graph = graphOf('1. e4 c6 2. d4 d5 3. e5');
    const [only] = graph.variations;
    if (only === undefined) throw new Error('no variation');
    expect(variationNamesOf(graph).taxonomyNames).toEqual({
      [only.id]: ADVANCE,
    });
    expect(plainVariationTitle(graph)(only)).toBe(ADVANCE);
    expect(variationLabelOf(graph)(only)).toBe(ADVANCE);
  });

  it('titles the PGN download with the derived name', () => {
    const graph = graphOf('1. e4 c6 2. d4 d5 3. e5');
    expect(exportPgn(graph, { title: plainVariationTitle })).toContain(
      `[Event "${ADVANCE}"]`,
    );
  });
});

describe('variationTitlesOf', () => {
  it('titles every variation by id, as the repertoire page does', () => {
    const second = variation('c2', { kind: 'index', number: 2 });
    const graph: RepertoireGraph = {
      side: 'white',
      variations: [
        variation('c1', { kind: 'custom', name: 'Main line' }),
        second,
      ],
      moves: [],
    };
    expect(variationTitlesOf(graph)).toEqual({
      c1: 'Main line',
      c2: variationLabelOf(graph)(second),
    });
  });
});
