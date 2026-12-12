import { describe, expect, it } from 'vitest';
import { knownWithoutLearning } from './move-state';

describe('knownWithoutLearning (R-274, R-151)', () => {
  it('reads a stored Review with a skip time as entered by "I know this"', () => {
    expect(
      knownWithoutLearning({ skippedAt: new Date('2026-11-01T09:00:00Z') }),
    ).toBe(true);
  });

  it('reads a stored Review without a skip time as entered by a learn pass', () => {
    expect(knownWithoutLearning({ skippedAt: null })).toBe(false);
  });
});
