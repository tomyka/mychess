// The search a prep check started from (R-326), kept in this tab only: what
// is kept reads back as it was; anything else, or a blocked storage, is none.
import { broadcastMonthSchema, fideIdSchema } from '@mychess/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseSavedSearch, saveSearch, type SavedSearch } from './saved-search';

const SAVED: SavedSearch = {
  search: {
    token: 'token-1',
    fideId: fideIdSchema.parse(13_400_002),
    player: {
      name: 'Jonaitis, Rokas',
      federation: 'LTU',
      title: null,
      standardRating: 2312,
    },
    snapshot: {
      progress: { total: 12, ready: 10, waiting: 2, unavailable: 0 },
      games: [
        {
          url: 'https://lichess.org/broadcast/synthetic/round-1/abc/game1',
          source: {
            kind: 'month',
            month: broadcastMonthSchema.parse('2026-10'),
          },
          official: true,
          date: '2026-10-14',
          event: 'Synthetic Open 2026',
          eco: 'B12',
          opening: 'Caro-Kann Defense: Advance Variation',
          family: 'Caro-Kann Defense',
          speed: 'rapid',
          colour: 'black',
          opponent: {
            name: 'Testas, Jonas',
            fideId: fideIdSchema.parse(90_000_002),
          },
          outcome: 'win',
        },
      ],
      truncated: false,
    },
  },
  prep: { side: 'black', ticks: { 'black Caro-Kann Defense': false } },
};

afterEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('saveSearch and parseSavedSearch', () => {
  it('reads back what was kept in the tab', () => {
    saveSearch(SAVED);
    const raw = window.sessionStorage.getItem('mychess.players.prep');
    expect(parseSavedSearch(raw)).toEqual(SAVED);
  });

  it('reads nothing, not JSON, or a copy that does not parse as none', () => {
    const json = (value: unknown) => JSON.stringify(value);
    const [found] = SAVED.search.snapshot.games;
    for (const raw of [
      null,
      '',
      '{',
      json({}),
      json({ ...SAVED, prep: { side: 'red', ticks: {} } }),
      json({ ...SAVED, search: { ...SAVED.search, fideId: 0 } }),
      // A link that is not a Lichess game's is never a link target.
      json({
        ...SAVED,
        search: {
          ...SAVED.search,
          snapshot: {
            ...SAVED.search.snapshot,
            games: [{ ...found, url: 'javascript:alert(1)' }],
          },
        },
      }),
    ])
      expect(parseSavedSearch(raw)).toBeNull();
  });

  it('keeps nothing, and throws nothing, when storage refuses', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => {
      saveSearch(SAVED);
    }).not.toThrow();
    expect(window.sessionStorage.getItem('mychess.players.prep')).toBeNull();
  });
});
