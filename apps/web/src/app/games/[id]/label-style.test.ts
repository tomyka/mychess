import { describe, expect, it } from 'vitest';
import { LABEL_STYLE } from './label-style';

describe('how a move label looks', () => {
  it('uses the standard annotation glyph and its own colour per label', () => {
    expect(LABEL_STYLE).toEqual({
      inaccuracy: { glyph: '?!', colour: 'text-inaccuracy' },
      mistake: { glyph: '?', colour: 'text-mistake' },
      blunder: { glyph: '??', colour: 'text-blunder' },
    });
  });
});
