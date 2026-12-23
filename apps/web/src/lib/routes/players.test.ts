import { describe, expect, it } from 'vitest';
import { playersAfterPrepPath, readPlayersQuery } from './players';

describe('players routes (R-326)', () => {
  /** A link's query as Next hands it to the page. */
  const queryOf = (link: string): Record<string, string> =>
    Object.fromEntries(new URL(link, 'http://x').searchParams);

  it('opens Players from a prep check with no FIDE ID in the address', () => {
    expect(playersAfterPrepPath).toBe('/players?from=prep');
  });

  it('restores the search only when opened from a prep check', () => {
    expect(readPlayersQuery(queryOf(playersAfterPrepPath))).toEqual({
      restore: true,
    });
    for (const from of [undefined, '', 'today', 'PREP', ['prep', 'prep']])
      expect(readPlayersQuery({ from })).toEqual({ restore: false });
  });
});
