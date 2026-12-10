import { describe, expect, it } from 'vitest';
import {
  PACE_IDS,
  PACES,
  paceForRating,
  paceOf,
  settingsOf,
  isPaceId,
} from './pace';

describe('paces (R-301)', () => {
  it('sets the numbers of each pace', () => {
    expect(settingsOf('gentle')).toEqual({
      reviewBudget: 10,
      breakEvery: 5,
      learningHold: 20,
      variationsPerDay: 1,
    });
    expect(settingsOf('steady')).toEqual({
      reviewBudget: 20,
      breakEvery: 10,
      learningHold: 40,
      variationsPerDay: 1,
    });
    expect(settingsOf('intensive')).toEqual({
      reviewBudget: 40,
      breakEvery: 10,
      learningHold: 80,
      variationsPerDay: 2,
    });
    expect(settingsOf('full')).toEqual({
      reviewBudget: 80,
      breakEvery: 20,
      learningHold: null,
      variationsPerDay: 3,
    });
  });

  it('names the pace whose numbers match, and custom otherwise', () => {
    for (const id of PACE_IDS) expect(paceOf(PACES[id])).toBe(id);
    expect(paceOf({ ...PACES.steady, reviewBudget: 25 })).toBe('custom');
    expect(paceOf({ ...PACES.full, learningHold: 500 })).toBe('custom');
  });

  it('knows a pace id', () => {
    expect(isPaceId('gentle')).toBe(true);
    expect(isPaceId('custom')).toBe(false);
    expect(isPaceId('')).toBe(false);
  });
});

describe('paceForRating (R-306)', () => {
  it.each([
    [0, 'gentle'],
    [1399, 'gentle'],
    [1400, 'steady'],
    [1999, 'steady'],
    [2000, 'intensive'],
    [2850, 'intensive'],
  ] as const)('suggests %i the %s pace', (rating, pace) => {
    expect(paceForRating(rating)).toBe(pace);
  });

  it('never suggests Full, which a player picks', () => {
    for (let rating = 0; rating <= 3000; rating += 50) {
      expect(paceForRating(rating)).not.toBe('full');
    }
  });
});
