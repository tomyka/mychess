// Which side a Pre-game prep starts on, and which of the opponent's games
// it reads (R-326): the opponent is the searched player.
import { describe, expect, it } from 'vitest';
import {
  facedSide,
  gamesAgainst,
  PREP_ENTRIES_MAX,
  prepSide,
} from './prep-side';

describe('facedSide', () => {
  it('is the other colour: an opponent with Black meets the Player of White', () => {
    expect(facedSide('black')).toBe('white');
    expect(facedSide('white')).toBe('black');
  });
});

describe('prepSide', () => {
  it('is the side the opponent has more games against', () => {
    expect(prepSide(['black', 'black', 'white'])).toBe('white');
    expect(prepSide(['white', 'white', 'black'])).toBe('black');
    expect(prepSide(['white'])).toBe('black');
  });
  it('is White on a tie or with no games', () => {
    expect(prepSide(['white', 'black'])).toBe('white');
    expect(prepSide([])).toBe('white');
  });
});

describe('gamesAgainst', () => {
  const games = [
    { colour: 'white' as const, id: 1 },
    { colour: 'black' as const, id: 2 },
    { colour: 'black' as const, id: 3 },
  ];
  it('keeps the games where the opponent had the other colour, in their order', () => {
    expect(gamesAgainst(games, 'white').map((g) => g.id)).toEqual([2, 3]);
    expect(gamesAgainst(games, 'black').map((g) => g.id)).toEqual([1]);
  });
});

describe('PREP_ENTRIES_MAX', () => {
  it('is the 50 ids a check address carries at most', () => {
    expect(PREP_ENTRIES_MAX).toBe(50);
  });
});
