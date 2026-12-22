// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { gapsCache, type GapsKey } from './gaps-cache';

const KEY: GapsKey = {
  accountId: 'rokas',
  repertoireId: 'r-1',
  version: 3,
  stamp: '2|2026-12-14T12:00:00.000Z|1|abc',
  day: '2026-12-22',
};

describe('gapsCache (#521)', () => {
  it('gives back what was stored under the same key', () => {
    const cache = gapsCache<string>(10);
    expect(cache.get(KEY)).toBeUndefined();
    cache.set(KEY, 'gaps');
    expect(cache.get({ ...KEY })).toBe('gaps');
  });

  it.each([
    ['a new version', { version: 4 }],
    ['a new games stamp', { stamp: '3|2026-12-14T13:00:00.000Z|1|abc' }],
    ['a new Vilnius day', { day: '2026-12-23' }],
    ['another account', { accountId: 'egle' }],
    ['another repertoire', { repertoireId: 'r-2' }],
  ])('misses on %s', (_, change: Partial<GapsKey>) => {
    const cache = gapsCache<string>(10);
    cache.set(KEY, 'gaps');
    expect(cache.get({ ...KEY, ...change })).toBeUndefined();
  });

  it('keeps fields apart, so no two keys run together', () => {
    const cache = gapsCache<string>(10);
    cache.set({ ...KEY, accountId: 'a|b', repertoireId: 'c' }, 'gaps');
    expect(
      cache.get({ ...KEY, accountId: 'a', repertoireId: 'b|c' }),
    ).toBeUndefined();
  });

  it('evicts the least recently used entry beyond its bound', () => {
    const cache = gapsCache<string>(2);
    const first = { ...KEY, version: 1 };
    const second = { ...KEY, version: 2 };
    const third = { ...KEY, version: 3 };
    cache.set(first, 'one');
    cache.set(second, 'two');
    cache.set(third, 'three');
    expect(cache.get(first)).toBeUndefined();
    expect(cache.get(second)).toBe('two');
    expect(cache.get(third)).toBe('three');
    // Reading `second` made `third` the oldest.
    expect(cache.get(second)).toBe('two');
    cache.set(first, 'one again');
    expect(cache.get(third)).toBeUndefined();
    expect(cache.get(second)).toBe('two');
    expect(cache.get(first)).toBe('one again');
  });

  it('stores a key once, replacing its value', () => {
    const cache = gapsCache<string>(2);
    const other = { ...KEY, version: 9 };
    cache.set(KEY, 'old');
    cache.set(KEY, 'new');
    cache.set(other, 'other');
    expect(cache.get(KEY)).toBe('new');
    expect(cache.get(other)).toBe('other');
  });
});
