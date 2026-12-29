import { describe, expect, it } from 'vitest';
import {
  openingFamily,
  openingVariation,
  openingVariationHead,
} from './family';

describe('openingFamily (#348, R-189, R-258)', () => {
  it.each([
    ['Sicilian Defense: Najdorf Variation', 'Sicilian Defense'],
    ['Sicilian Defense: Najdorf Variation, English Attack', 'Sicilian Defense'],
    ['Russian Game', 'Russian Game'],
    ["  Queen's Gambit Declined  : Exchange", "Queen's Gambit Declined"],
    ['Caro-Kann Defense: Advance: odd', 'Caro-Kann Defense'],
  ])('reads %j as the family %j', (name, family) => {
    expect(openingFamily(name)).toBe(family);
  });

  it.each([[null], [''], ['   '], [': Najdorf Variation'], ['  : x']])(
    'gives no family for %j',
    (name) => {
      expect(openingFamily(name)).toBeNull();
    },
  );
});

describe('openingVariation (#347 F2)', () => {
  it.each([
    ['Sicilian Defense: Najdorf Variation', 'Najdorf Variation'],
    [
      'Sicilian Defense: Najdorf Variation, English Attack',
      'Najdorf Variation, English Attack',
    ],
    ["Queen's Gambit Declined  :  Exchange ", 'Exchange'],
    ['Caro-Kann Defense: Advance: odd', 'Advance: odd'],
  ])('reads %j as the variation %j', (name, variation) => {
    expect(openingVariation(name)).toBe(variation);
  });

  it.each([
    [null],
    ['Russian Game'],
    ['Russian Game:'],
    ['Russian Game:   '],
    [': Najdorf Variation'],
  ])('gives no variation for %j', (name) => {
    expect(openingVariation(name)).toBeNull();
  });
});

describe('openingVariationHead (R-328)', () => {
  it.each([
    ['Ruy Lopez: Closed, Chigorin Defense', 'Closed'],
    ['Sicilian Defense: Najdorf Variation', 'Najdorf Variation'],
    [
      'Sicilian Defense: Najdorf Variation, English Attack, Anti-English',
      'Najdorf Variation',
    ],
    [
      'French Defense:  Advance Variation  , Paulsen Attack',
      'Advance Variation',
    ],
    ['Caro-Kann Defense: Advance: odd', 'Advance: odd'],
  ])('reads %j as the head %j', (name, head) => {
    expect(openingVariationHead(name)).toBe(head);
  });

  it.each([
    [null],
    ['Russian Game'],
    ['Russian Game:'],
    ['Russian Game: , Something'],
    [': Najdorf Variation'],
  ])('gives no head for %j', (name) => {
    expect(openingVariationHead(name)).toBeNull();
  });
});
