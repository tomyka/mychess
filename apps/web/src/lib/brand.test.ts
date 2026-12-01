import { describe, expect, it } from 'vitest';
import { BRAND, BRAND_PARTS, MARK_COLOURS } from './brand';

describe('the brand (R-170, R-280)', () => {
  it('is shown in two parts that spell the one name', () => {
    expect(BRAND_PARTS).toEqual(['My', 'Chess']);
    expect(BRAND_PARTS.join('')).toBe(BRAND);
  });

  it('names the mark in green, white and yellow', () => {
    expect(MARK_COLOURS).toEqual({
      tile: '#006a44',
      glyph: '#ffffff',
      node: '#fdb913',
    });
  });
});
