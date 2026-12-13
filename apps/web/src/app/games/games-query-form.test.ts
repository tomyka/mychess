import { describe, expect, it } from 'vitest';
import { ALL_GAMES } from '../../lib/routes';
import { activeFilters, hasQuery, submittedPath } from './games-query-form';

const form = (fields: Record<string, string>): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe('submittedPath (#484)', () => {
  it('keeps the filters when the search is sent, back at page 1', () => {
    const base = {
      ...ALL_GAMES,
      side: 'black',
      outcome: 'loss',
      page: 3,
    } as const;
    expect(submittedPath(base, form({ q: 'najdorf' }))).toBe(
      '/games?q=najdorf&side=black&result=loss',
    );
  });

  it('keeps the search when the filters are sent', () => {
    const base = { ...ALL_GAMES, q: 'B90', side: 'white' } as const;
    expect(
      submittedPath(
        base,
        form({ side: '', result: 'win', opening: 'Italian Game' }),
      ),
    ).toBe('/games?q=B90&result=win&opening=Italian+Game');
  });

  it('sends the speed with the filters, and drops it sent as All (R-313)', () => {
    expect(submittedPath(ALL_GAMES, form({ speed: 'blitz' }))).toBe(
      '/games?speed=blitz',
    );
    expect(
      submittedPath(
        { ...ALL_GAMES, speed: 'blitz', side: 'white' },
        form({ speed: '' }),
      ),
    ).toBe('/games?side=white');
  });

  it('drops a search sent empty, and leads to plain My games', () => {
    expect(submittedPath({ ...ALL_GAMES, q: 'x' }, form({ q: '  ' }))).toBe(
      '/games',
    );
  });

  it('ignores a file field', () => {
    const data = form({ q: 'a' });
    data.set('upload', new Blob(['x']));
    expect(submittedPath(ALL_GAMES, data)).toBe('/games?q=a');
  });
});

describe('activeFilters', () => {
  it('counts the side, the result, where played, the speed and the opening, not the search', () => {
    expect(activeFilters(ALL_GAMES)).toBe(0);
    expect(activeFilters({ ...ALL_GAMES, q: 'x' })).toBe(0);
    expect(activeFilters({ ...ALL_GAMES, speed: 'blitz' })).toBe(1);
    expect(
      activeFilters({
        ...ALL_GAMES,
        side: 'white',
        outcome: 'draw',
        played: 'online',
        speed: 'rapid',
        opening: 'Italian Game',
      }),
    ).toBe(5);
  });
});

describe('hasQuery', () => {
  it('is set by a search or by any filter', () => {
    expect(hasQuery(ALL_GAMES)).toBe(false);
    expect(hasQuery({ ...ALL_GAMES, page: 3 })).toBe(false);
    expect(hasQuery({ ...ALL_GAMES, q: 'x' })).toBe(true);
    expect(hasQuery({ ...ALL_GAMES, side: 'black' })).toBe(true);
    expect(hasQuery({ ...ALL_GAMES, outcome: 'win' })).toBe(true);
    expect(hasQuery({ ...ALL_GAMES, opening: 'Italian Game' })).toBe(true);
    expect(hasQuery({ ...ALL_GAMES, speed: 'unknown' })).toBe(true);
  });
});
