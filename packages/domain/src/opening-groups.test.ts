import { describe, expect, it } from 'vitest';
import { openingGroups } from './opening-groups';

const card = (id: string, opening: string | null) => ({ id, opening });

describe('openingGroups (R-257 to R-259)', () => {
  it('puts the openings in English order, the cards with none last', () => {
    const groups = openingGroups([
      card('a', null),
      card('b', 'Sicilian Defense'),
      card('c', 'Caro-Kann Defense'),
      card('d', "Queen's Pawn Game"),
    ]);
    expect(groups.map((g) => g.opening)).toEqual([
      'Caro-Kann Defense',
      "Queen's Pawn Game",
      'Sicilian Defense',
      null,
    ]);
  });

  it('keeps the cards of a group in the order they came in', () => {
    const groups = openingGroups([
      card('z', 'Sicilian Defense'),
      card('x', 'French Defense'),
      card('a', 'Sicilian Defense'),
      card('m', 'Sicilian Defense'),
    ]);
    expect(groups).toEqual([
      { opening: 'French Defense', items: [card('x', 'French Defense')] },
      {
        opening: 'Sicilian Defense',
        items: [
          card('z', 'Sicilian Defense'),
          card('a', 'Sicilian Defense'),
          card('m', 'Sicilian Defense'),
        ],
      },
    ]);
  });

  it('gives one "Other" group when no card names an opening, and none for no cards', () => {
    expect(openingGroups([card('a', null), card('b', null)])).toEqual([
      { opening: null, items: [card('a', null), card('b', null)] },
    ]);
    expect(openingGroups([])).toEqual([]);
  });
});
