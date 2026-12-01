import { PGN_LIMITS } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  byteLength,
  holding,
  NO_SOURCE,
  shown,
  sourceOf,
  sourceRefusal,
} from './pgn-source';

const file = (bytes: number): File => new File(['x'.repeat(bytes)], 'a.pgn');

describe('holding', () => {
  it('holds a file alone, clearing the paste', () => {
    const chosen = file(3);
    expect(holding(chosen)).toEqual({ file: chosen, pasted: '' });
  });

  it('holds pasted text alone, clearing the file', () => {
    expect(holding('1. e4')).toEqual({ file: null, pasted: '1. e4' });
  });

  it('holds nothing for null', () => {
    expect(holding(null)).toEqual(NO_SOURCE);
  });
});

describe('sourceOf', () => {
  it('is the pasted text when it is not blank', () => {
    expect(sourceOf({ file: file(1), pasted: '1. e4' })).toBe('1. e4');
  });

  it('is the file when the paste is blank', () => {
    const chosen = file(1);
    expect(sourceOf({ file: chosen, pasted: ' \n\t' })).toBe(chosen);
  });

  it('is null for neither', () => {
    expect(sourceOf(NO_SOURCE)).toBeNull();
    expect(sourceOf({ file: null, pasted: '   ' })).toBeNull();
  });
});

describe('byteLength', () => {
  it('counts UTF-8 bytes, not characters', () => {
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('ą')).toBe(2);
  });
});

describe('sourceRefusal', () => {
  const tooLarge = { key: 'pgn.tooLarge', limit: PGN_LIMITS.bytes };

  it('refuses a file over the byte limit', () => {
    expect(sourceRefusal(file(PGN_LIMITS.bytes + 1))).toEqual(tooLarge);
  });

  it('allows a file at the byte limit', () => {
    expect(sourceRefusal(file(PGN_LIMITS.bytes))).toBeNull();
  });

  it('refuses pasted text over the byte limit, counted in bytes', () => {
    const wide = 'ą'.repeat(PGN_LIMITS.bytes / 2 + 1);
    expect(wide.length).toBeLessThan(PGN_LIMITS.bytes);
    expect(sourceRefusal(wide)).toEqual(tooLarge);
  });

  it('allows short pasted text', () => {
    expect(sourceRefusal('1. e4')).toBeNull();
  });
});

describe('shown', () => {
  it('names the too-large limit in MB', () => {
    expect(shown({ key: 'pgn.tooLarge', limit: 2 * 1024 * 1024 })).toEqual({
      key: 'pgn.tooLarge',
      limit: 2,
    });
  });

  it('leaves another key own limit as it is', () => {
    expect(shown({ key: 'other', limit: 500 })).toEqual({
      key: 'other',
      limit: 500,
    });
  });

  it('leaves a message without a limit without one', () => {
    expect(shown({ key: 'pgn.tooLarge' })).toEqual({ key: 'pgn.tooLarge' });
  });
});
