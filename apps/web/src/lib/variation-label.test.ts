import {
  numbering,
  positionKey,
  START_KEY,
  type Variation,
  type VariationDistinction,
  type VariationNameSource,
  type MoveParts,
} from '@mychess/chess';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { LOCALE, MESSAGES } from '../i18n/catalogue';
import {
  variationLabel,
  variationTitles,
  plainVariationLabel,
  type VariationNames,
  type VariationTranslator,
} from './variation-label';

const variation = (id: string, nameSource: VariationNameSource): Variation => ({
  id,
  rootKey: START_KEY,
  intro: null,
  nameSource,
});

const translate = createTranslator({ locale: LOCALE, messages: MESSAGES });
const EN: VariationTranslator = (key, values) => translate(key, values);

/** A root with Black to move: after 1. e4. */
const BLACK_ROOT = positionKey(
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
);

const move = (
  ply: number,
  san: string,
  whiteFirst = true,
  nags: readonly number[] = [],
): MoveParts =>
  numbering(whiteFirst ? START_KEY : BLACK_ROOT).parts(ply, { san, nags });

/** The coach persona's Caro-Kann: variations 1 (B12) and 5 (B11), #301. */
const ADVANCE = variation('c1', { kind: 'eco', eco: 'B12' });
const TWO_KNIGHTS = variation('c5', { kind: 'eco', eco: 'B11' });
const KARO_KAN_DISTINCTIONS: Readonly<Record<string, VariationDistinction>> = {
  c1: { eco: 'B12', firstMove: move(4, 'e5') },
  c5: { eco: 'B11', firstMove: move(2, 'Nc3') },
};

describe('variationTitles (R-158)', () => {
  const caroKann = (): string => 'Caro-Kann Defense';

  it('gives variations that share a title their ECO code and first move', () => {
    expect(
      variationTitles(
        [ADVANCE, TWO_KNIGHTS],
        caroKann,
        KARO_KAN_DISTINCTIONS,
        EN,
      ),
    ).toEqual({
      c1: 'Caro-Kann Defense (B12, 3. e5)',
      c5: 'Caro-Kann Defense (B11, 2. Nc3)',
    });
  });

  it('keeps unique titles plain, beside a shared one', () => {
    const london = variation('c2', { kind: 'custom', name: 'London' });
    const titles = variationTitles(
      [ADVANCE, london, TWO_KNIGHTS],
      (c) => (c.id === 'c2' ? 'London' : 'Caro-Kann Defense'),
      {
        ...KARO_KAN_DISTINCTIONS,
        c2: { eco: 'D02', firstMove: move(0, 'd4') },
      },
      EN,
    );
    expect(titles).toEqual({
      c1: 'Caro-Kann Defense (B12, 3. e5)',
      c2: 'London',
      c5: 'Caro-Kann Defense (B11, 2. Nc3)',
    });
  });

  it('writes only the move without an ECO code, numbered from Black', () => {
    const a = variation('a', { kind: 'custom', name: 'Mine' });
    const b = variation('b', { kind: 'custom', name: 'Mine' });
    const distinctions = {
      a: { eco: null, firstMove: move(2, 'd5', false) },
      b: { eco: null, firstMove: move(0, 'c6', false) },
    };
    expect(variationTitles([a, b], () => 'Mine', distinctions, EN)).toEqual({
      a: 'Mine (2... d5)',
      b: 'Mine (1... c6)',
    });
  });

  it('writes the move with its signs, its number kept on its line (R-268)', () => {
    const a = variation('a', { kind: 'custom', name: 'Mine' });
    const b = variation('b', { kind: 'custom', name: 'Mine' });
    const distinctions = {
      a: { eco: null, firstMove: move(4, 'e5', true, [5, 14]) },
      b: { eco: null, firstMove: move(4, 'Nc3') },
    };
    expect(variationTitles([a, b], () => 'Mine', distinctions, EN)).toEqual({
      a: 'Mine (3. e5!? ⩲)',
      b: 'Mine (3. Nc3)',
    });
  });

  it('writes only the ECO code when no move of its own is left', () => {
    const a = variation('a', { kind: 'eco', eco: 'B12' });
    const b = variation('b', { kind: 'eco', eco: 'B12' });
    const distinctions = {
      a: { eco: 'B12', firstMove: null },
      b: { eco: 'B12', firstMove: move(5, 'Bf5') },
    };
    expect(variationTitles([a, b], () => 'Caro', distinctions, EN)).toEqual({
      a: 'Caro (B12)',
      b: 'Caro (B12, 3... Bf5)',
    });
  });

  it('leaves a shared title as it is with neither, or without a distinction', () => {
    const a = variation('a', { kind: 'custom', name: 'X' });
    const b = variation('b', { kind: 'custom', name: 'X' });
    expect(
      variationTitles(
        [a, b],
        () => 'X',
        { a: { eco: null, firstMove: null } },
        EN,
      ),
    ).toEqual({ a: 'X', b: 'X' });
  });
});

describe('variationLabel', () => {
  const names = (
    distinctions: VariationNames['distinctions'] = {},
  ): VariationNames => ({
    taxonomyNames: {
      c1: 'London System',
      a: 'London System',
      b: 'London System',
    },
    distinctions,
  });

  it('names an ECO variation from the names it was given, or by its code', () => {
    const d02 = variation('c1', { kind: 'eco', eco: 'D02' });
    const a00 = variation('c2', { kind: 'eco', eco: 'A00' });
    const label = variationLabel(EN, names(), [d02, a00]);
    expect(label(d02)).toBe('London System');
    expect(label(a00)).toBe('A00');
  });

  it('keeps a custom or header name as it is', () => {
    const custom = variation('c1', { kind: 'custom', name: 'Mine' });
    const header = variation('c2', { kind: 'header', name: 'Event' });
    const label = variationLabel(EN, names(), [custom, header]);
    expect(label(custom)).toBe('Mine');
    expect(label(header)).toBe('Event');
  });

  it('numbers an untitled variation through the catalogue', () => {
    const third = variation('c3', { kind: 'index', number: 3 });
    expect(variationLabel(EN, names(), [third])(third)).toBe('Variation 3');
  });

  it('tells apart two variations named after the same opening', () => {
    const a = variation('a', { kind: 'eco', eco: 'D02' });
    const b = variation('b', { kind: 'eco', eco: 'D02' });
    const label = variationLabel(
      EN,
      names({
        a: { eco: 'D02', firstMove: move(2, 'Bf4') },
        b: { eco: 'D02', firstMove: move(2, 'Nf3') },
      }),
      [a, b],
    );
    expect(label(a)).toBe('London System (D02, 2. Bf4)');
    expect(label(b)).toBe('London System (D02, 2. Nf3)');
  });

  it('names a variation outside the list by its plain title', () => {
    const other = variation('z', { kind: 'custom', name: 'Other' });
    expect(variationLabel(EN, names(), [])(other)).toBe('Other');
  });
});

describe('plainVariationLabel (R-216)', () => {
  it('names a variation by its own taxonomy name, by id, else by its code', () => {
    const advance = variation('c1', { kind: 'eco', eco: 'B12' });
    const other = variation('c2', { kind: 'eco', eco: 'B12' });
    const label = plainVariationLabel(EN, {
      taxonomyNames: { c1: 'Caro-Kann Defense: Advance Variation' },
      distinctions: {},
    });
    expect(label(advance)).toBe('Caro-Kann Defense: Advance Variation');
    expect(label(other)).toBe('B12');
  });
});
