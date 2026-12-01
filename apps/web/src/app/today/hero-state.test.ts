import { describe, expect, it } from 'vitest';
import { heroState } from './hero-state';

/** `variationId` of repertoire r-1 to learn, or none when null. */
const s = (due: number, variationId: string | null, cards: number) => ({
  due,
  learn: variationId === null ? null : { repertoireId: 'r-1', variationId },
  cards,
});

describe('heroState', () => {
  it('is empty without a trained repertoire, whatever the counts', () => {
    expect(heroState(s(0, null, 0))).toBe('empty');
    expect(heroState(s(3, 'c1', 0))).toBe('empty');
  });

  it('is due when anything is due', () => {
    expect(heroState(s(1, 'c1', 1))).toBe('due');
    expect(heroState(s(1, null, 1))).toBe('due');
  });

  it('is learn when nothing is due and a variation may be learned (R-273)', () => {
    expect(heroState(s(0, 'c1', 1))).toBe('learn');
  });

  it('is done when nothing is due or may be learned', () => {
    expect(heroState(s(0, null, 2))).toBe('done');
  });
});
