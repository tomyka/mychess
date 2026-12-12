import { describe, expect, it } from 'vitest';
import { importTargets, mayJoin } from './import-targets';

describe('mayJoin (R-101)', () => {
  it('lets an upload join a repertoire of its side only', () => {
    expect(mayJoin('white', 'white')).toBe(true);
    expect(mayJoin('black', 'black')).toBe(true);
    expect(mayJoin('white', 'black')).toBe(false);
    expect(mayJoin('black', 'white')).toBe(false);
  });
});

describe('importTargets (R-101)', () => {
  const caroKann = { id: 'r1', name: 'Karo-Kan', side: 'black' } as const;
  const italian = { id: 'r2', name: 'Italų', side: 'white' } as const;
  const sicilian = { id: 'r3', name: 'Sicilietiška', side: 'black' } as const;
  const repertoires = [caroKann, italian, sicilian];

  it('keeps the repertoires of the upload’s side, in their order', () => {
    expect(importTargets(repertoires, 'black')).toEqual([caroKann, sicilian]);
    expect(importTargets(repertoires, 'white')).toEqual([italian]);
  });

  it('keeps none when the account has no repertoire of that side', () => {
    expect(importTargets([italian], 'black')).toEqual([]);
  });
});
