/**
 * Every persona repertoire line (PERSONA_REPERTOIRES, and the variations
 * Dovydas added to his Najdorf fork) imports whole for its side, and
 * classifies into the opening family its doc names. Pure: no database.
 * The family table is keyed by the data's own labels, so a variation added
 * or renamed without its family fails here.
 */
import { classify } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  importVariations,
  type PersonaRepertoire,
  type VariationLines,
} from '../src/testing/personas/lines';
import { PERSONA_REPERTOIRES } from '../src/testing/personas/repertoires';
import {
  NAJDORF,
  NAJDORF_FORK_VARIATIONS,
} from '../src/testing/personas/repertoires-2000plus';

/** Each variation's family, one pattern per line, by repertoire handle. */
const FAMILIES: Readonly<
  Record<string, Readonly<Record<string, readonly RegExp[]>>>
> = {
  italian: {
    'Giuoco Pianissimo': [/^C5/],
    'Two Knights, transposes': [/^C5/],
    'Two Knights, 4...Be7': [/^C5/],
    Petrov: [/^C4[23]/],
    'vs Sicilian, Bb5+': [/^B5[12]/],
    'vs French, Exchange': [/^C01/],
    'vs Caro-Kann, Advance': [/^B12/],
    'vs Scandinavian': [/^B01/],
  },
  'open-games': {
    Italian: [/^C5/],
    'Ruy Lopez': [/^C[6-9]/],
    Scotch: [/^C45/],
    'Four Knights': [/^C4[6-9]/],
  },
  qgd: {
    'QGD Orthodox': [/^D6/],
    'vs London': [/^D0[02]/],
  },
  'queens-gambit': {
    'QGD Exchange, Carlsbad': [/^D3[5-6]/],
    'Slav, 4...dxc4 5.a4': [/^D1/],
    'QGA, 3.e4': [/^D20/],
    'Albin Countergambit': [/^D0[89]/],
    'Nimzo-Indian, Rubinstein': [/^E[45]/],
    "King's Indian, Classical": [/^E9/],
  },
  slav: {
    'Main line 5.a4': [/^D1/],
    '4.e3 Bf5': [/^D1/],
    Exchange: [/^D1/],
    'vs London': [/^D/],
  },
  najdorf: {
    'EA 6...e5': [/^B9/],
    'Poisoned Pawn': [/^B9/],
    '6.Be2': [/^B9/],
  },
  'najdorf-e6': { 'EA 6...e6': [/^B9/] },
  'caro-kann': {
    'Advance, Short variation': [/^B12/],
    Classical: [/^B1[89]/],
    Exchange: [/^B13/],
    Panov: [/^B1[34]/],
    'Two Knights': [/^B1[01]/],
  },
  'coach-catalan': { 'Open 7.Qc2 a6 8.Qxc4': [/^E0/] },
  london: {
    'London vs ...d5': [/^D0[02]/],
    "London vs King's Indian setup": [/^A4[5-8]/],
  },
  taimanov: {
    'English Attack': [/^B4/],
    '6.Be2': [/^B4/],
    '6.g3': [/^B4/],
    '3.Nc3 move order': [/^B4/],
    Alapin: [/^B22/],
    'Smith-Morra': [/^B2[12]/],
  },
  catalan: {
    'Open 7.Qc2 a6 8.Qxc4': [/^E0/],
    '6...c5': [/^E0/],
    'Closed 6...Nbd7': [/^E0/],
    '3...Bb4+': [/^E(0|11)/],
    // Grunfeld, King's Indian, Benoni and Dutch fianchetto lines.
    '1...g6 / 1...c5 / 1...f5': [/^D7/, /^E6/, /^A[67]/, /^A[89]/],
  },
  'catalan-a4': { 'Open 8.a4 Bd7': [/^E0/] },
  'najdorf-ng4': { '6.Be3 Ng4': [/^B9/] },
  nimzo: {
    'Nimzo 4.Qc2': [/^E3[2-9]/],
    'Nimzo 4.e3': [/^E[45]/],
    'Nimzo 4.f3': [/^E2/],
    'Nimzo 4.Bg5': [/^E3[01]/],
    'QID 4.g3 Ba6': [/^E1[5-9]/],
    'QID Petrosian': [/^E12/],
    'vs London': [/^(A4|D0)/],
    Mikenas: [/^A1[89]/],
  },
  'najdorf-fork': {
    'EA 6...e5': [/^B9/],
    'Poisoned Pawn': [/^B9/],
    '6.Be2': [/^B9/],
    '6.h3': [/^B9/],
    '6.Bc4': [/^B(87|9)/],
    'Moscow 3.Bb5+': [/^B5[12]/],
    Alapin: [/^B22/],
    'Grand Prix': [/^B2[3-6]/],
  },
};

/** Dovydas's fork: the coach's Najdorf plus the variations he added. */
const FORK: PersonaRepertoire = {
  ...NAJDORF,
  handle: 'najdorf-fork',
  owner: '2000plus',
  variations: [...NAJDORF.variations, ...NAJDORF_FORK_VARIATIONS],
};

const REPERTOIRES = [...PERSONA_REPERTOIRES, FORK];

/** The SANs of a movetext line such as `1. e4 e5 2. Nf3`. */
const sansOf = (line: string): string[] =>
  line.split(/\s+/).filter((token) => token !== '' && !/^\d+\./.test(token));

/** The ECO code each line of `variation` reaches, `none` when it has none. */
const codesOf = ({ lines }: VariationLines): string[] =>
  lines.map((line) => classify(sansOf(line))?.code ?? 'none');

describe.each(REPERTOIRES.map((r) => [r.handle, r] as const))(
  'the persona repertoire %s',
  (handle, repertoire) => {
    const families = FAMILIES[handle] ?? {};

    it('imports every line whole for its side: legal, and no second answer (R-54)', () => {
      const { graph } = importVariations(
        repertoire.side,
        repertoire.variations,
      );
      expect(graph.variations).toHaveLength(repertoire.variations.length);
    });

    it('has a family for each of its variations, and no other', () => {
      expect(Object.keys(families)).toEqual(
        repertoire.variations.map((v) => v.name),
      );
    });

    it.each(repertoire.variations.map((v) => [v.name, v] as const))(
      '%s classifies into the family its doc names',
      (name, variation) => {
        const codes = codesOf(variation);
        const expected = families[name] ?? [];
        expect(codes).toHaveLength(expected.length);
        codes.forEach((code, i) => {
          expect(code).toMatch(expected[i] ?? /^$/);
        });
      },
    );
  },
);
