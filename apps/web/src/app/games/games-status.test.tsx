import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { ALL_GAMES, type GamesQuery } from '../../lib/routes';
import { GamesStatus } from './games-status';

const g = MESSAGES.games;

function show(query: GamesQuery, shown = 25, total = 31): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GamesStatus query={query} shown={shown} total={total} />
    </NextIntlClientProvider>,
  );
}

describe('GamesStatus (#484)', () => {
  it('counts the games shown of those that match, with no Clear filters', () => {
    show(ALL_GAMES);
    expect(screen.getByRole('status').textContent).toBe('25 of 31 games');
    expect(screen.queryByRole('link', { name: g.filters.clear })).toBeNull();
  });

  it('names the search and each filter set, in order, and offers Clear filters', () => {
    show({
      ...ALL_GAMES,
      q: 'Jonas',
      side: 'black',
      outcome: 'loss',
      played: 'otb',
      speed: 'blitz',
      opening: 'Sicilian Defense',
    });
    expect(screen.getByRole('status').textContent).toBe(
      '25 of 31 games · matching “Jonas” · Black · Lost · Over the board · Blitz · Sicilian Defense',
    );
    expect(
      screen.getByRole('link', { name: g.filters.clear }).getAttribute('href'),
    ).toBe('/games');
  });

  it('offers Clear filters for a search alone', () => {
    show({ ...ALL_GAMES, q: 'x' }, 0, 0);
    expect(screen.getByRole('status').textContent).toBe(
      '0 of 0 games · matching “x”',
    );
    expect(screen.getByRole('link', { name: g.filters.clear })).toBeDefined();
  });
});
