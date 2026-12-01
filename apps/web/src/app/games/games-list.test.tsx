import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { GamesQuery } from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { GamesFilters } from './games-filters';
import { GamesList } from './games-list';

const g = MESSAGES.games;

const ALL: GamesQuery = { side: null, outcome: null, page: 1 };

const game = (over: Partial<GameRow>): GameRow => ({
  id: 'g1',
  source: 'pgn',
  white: 'Rokas',
  black: 'Jonas',
  result: '1-0',
  playedOn: '2026-03-14',
  event: 'Club night',
  eco: 'C50',
  opening: 'Italian Game: Giuoco Piano',
  side: 'white',
  createdAt: new Date('2026-03-15T10:00:00Z'),
  outcome: 'win',
  ...over,
});

function show(games: GameRow[], total: number, query: GamesQuery = ALL): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GamesList games={games} total={total} query={query} />
    </NextIntlClientProvider>,
  );
}

describe('GamesList (#434)', () => {
  it('shows the side opponent, the badge, the side, the date, the opening and links to the game', () => {
    show(
      [
        game({}),
        game({
          id: 'g2',
          side: 'black',
          outcome: 'loss',
          playedOn: null,
          white: 'Aiste',
          black: 'Rokas',
        }),
      ],
      2,
    );
    const rows = screen.getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/games/g1',
      '/games/g2',
    ]);
    const first = within(screen.getByRole('link', { name: /vs Jonas/ }));
    expect(first.getByText('vs Jonas')).toBeDefined();
    expect(first.getByText(g.outcome.win)).toBeDefined();
    expect(first.getByText(g.row.asWhite)).toBeDefined();
    expect(first.getByText('Mar 14, 2026 · Club night')).toBeDefined();
    expect(first.getByText(/C50/)).toBeDefined();
    const second = within(screen.getByRole('link', { name: /vs Aiste/ }));
    expect(second.getByText('vs Aiste')).toBeDefined();
    expect(second.getByText(g.outcome.loss)).toBeDefined();
    expect(second.getByText(g.row.asBlack)).toBeDefined();
    expect(second.getByText(`${g.row.unknownDate} · Club night`)).toBeDefined();
  });

  it('labels a draw and an unfinished game', () => {
    show(
      [
        game({ id: 'a', outcome: 'draw' }),
        game({ id: 'b', outcome: 'unknown' }),
      ],
      2,
    );
    expect(screen.getByText(g.outcome.draw)).toBeDefined();
    expect(screen.getByText(g.outcome.unknown)).toBeDefined();
  });

  it('explains the section and offers Add games when there are none and no filter', () => {
    show([], 0);
    expect(screen.getByText(g.empty)).toBeDefined();
    expect(screen.getByRole('link', { name: g.add }).getAttribute('href')).toBe(
      '/games/import',
    );
    expect(screen.queryByText(g.noneMatch)).toBeNull();
  });

  it('says nothing matches, without the add link, when a filter is set', () => {
    show([], 0, { ...ALL, side: 'black' });
    expect(screen.getByText(g.noneMatch)).toBeDefined();
    expect(screen.queryByRole('link', { name: g.add })).toBeNull();
    expect(screen.queryByText(g.empty)).toBeNull();
  });

  it('offers Show more with the next page while more remain, and counts them', () => {
    show([game({})], 30, { side: 'white', outcome: null, page: 2 });
    expect(
      screen.getByRole('link', { name: g.more }).getAttribute('href'),
    ).toBe('/games?side=white&page=3');
    expect(screen.getByText('1 of 30 games')).toBeDefined();
  });

  it('offers no Show more once everything is shown', () => {
    show([game({})], 1);
    expect(screen.queryByRole('link', { name: g.more })).toBeNull();
  });
});

describe('GamesFilters (#434)', () => {
  function filters(query: GamesQuery): void {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <GamesFilters query={query} />
      </NextIntlClientProvider>,
    );
  }

  it('links each side and result, keeping the other filter and going back to page 1', () => {
    filters({ side: 'white', outcome: 'loss', page: 3 });
    const side = within(
      screen.getByRole('navigation', { name: g.filters.side }),
    ).getAllByRole('link');
    expect(side.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      [g.filters.all, '/games?result=loss'],
      [g.filters.white, '/games?side=white&result=loss'],
      [g.filters.black, '/games?side=black&result=loss'],
    ]);
    const result = within(
      screen.getByRole('navigation', { name: g.filters.result }),
    ).getAllByRole('link');
    expect(result.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      [g.filters.all, '/games?side=white'],
      [g.filters.win, '/games?side=white&result=win'],
      [g.filters.draw, '/games?side=white&result=draw'],
      [g.filters.loss, '/games?side=white&result=loss'],
    ]);
  });

  it('marks the chosen side and result', () => {
    filters({ side: 'white', outcome: 'loss', page: 1 });
    const current = screen
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'true')
      .map((l) => l.textContent);
    expect(current).toEqual([g.filters.white, g.filters.loss]);
  });

  it('marks All when nothing is chosen', () => {
    filters(ALL);
    expect(
      screen
        .getAllByRole('link')
        .filter((l) => l.getAttribute('aria-current') === 'true')
        .map((l) => l.textContent),
    ).toEqual([g.filters.all, g.filters.all]);
  });
});
