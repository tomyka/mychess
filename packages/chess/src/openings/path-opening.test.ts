import { describe, expect, it } from 'vitest';
import {
  deepestNamed,
  openingOnPath,
  pathKeys,
  type NamedPositions,
} from './path-opening';

const A = { code: 'A00', name: 'Shallow' };
const B = { code: 'B00', name: 'Deep' };
const NAMED: NamedPositions = { a: A, b: B };
const move = (from: string, to: string) => ({ from, to });

describe('pathKeys', () => {
  it('lists each move’s start, then the last move’s end', () => {
    expect(pathKeys([move('s', 'a'), move('a', 'x'), move('x', 'b')])).toEqual([
      's',
      'a',
      'x',
      'b',
    ]);
  });

  it('is empty at the root', () => {
    expect(pathKeys([])).toEqual([]);
  });
});

describe('deepestNamed', () => {
  const lookUp = (key: string) => NAMED[key];

  it('takes the deepest named position', () => {
    expect(deepestNamed(['s', 'a', 'x', 'b', 'y'], lookUp)).toBe(B);
  });

  it('does not count a repeated position as a new match', () => {
    expect(deepestNamed(['a', 'b', 'a'], lookUp)).toBe(B);
  });

  it('is null when nothing is named', () => {
    expect(deepestNamed(['s', 'x'], lookUp)).toBeNull();
    expect(deepestNamed([], lookUp)).toBeNull();
  });
});

describe('openingOnPath (R-263)', () => {
  it('names the path’s current position from the named positions given', () => {
    expect(openingOnPath([move('s', 'a')], NAMED)).toBe(A);
    expect(openingOnPath([move('s', 'a'), move('a', 'b')], NAMED)).toBe(B);
  });

  it('is null at the root and where nothing is named', () => {
    expect(openingOnPath([], NAMED)).toBeNull();
    expect(openingOnPath([move('s', 'x')], NAMED)).toBeNull();
  });
});
