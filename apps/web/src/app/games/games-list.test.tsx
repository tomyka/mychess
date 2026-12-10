import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { ALL_GAMES, type GamesQuery } from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { GamesList } from './games-list';

vi.mock('./import-lichess-actions', () => ({
  importFromLichessAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const g = MESSAGES.games;

const LICHESS = {
  linked: false,
  synced: { syncedAt: null, now: '2026-12-10T12:00:00.000Z' },
};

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

const LOST_AS_BLACK = game({
  id: 'g2',
  side: 'black',
  outcome: 'loss',
  playedOn: null,
  white: 'Aiste',
  black: 'Rokas',
  event: 'Rapid',
});

function show(
  games: GameRow[],
  total: number,
  query: GamesQuery = ALL_GAMES,
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GamesList games={games} total={total} query={query} lichess={LICHESS} />
    </NextIntlClientProvider>,
  );
}

/** The phone rows: the list's links, in order. */
const phoneRows = (): HTMLElement[] =>
  within(screen.getByRole('list')).getAllByRole('link');

/** The table's body rows, without the header row. */
const tableRows = (): HTMLElement[] =>
  within(screen.getByRole('table', { name: g.table.caption }))
    .getAllByRole('row')
    .slice(1);

describe('GamesList phone rows (#434, #484)', () => {
  it('links each row to its game, newest first as given', () => {
    show([game({}), LOST_AS_BLACK], 2);
    expect(phoneRows().map((row) => row.getAttribute('href'))).toEqual([
      '/games/g1',
      '/games/g2',
    ]);
  });

  it('shows the opponent and the date, then the result word, the opening and the side', () => {
    show([game({}), LOST_AS_BLACK], 2);
    const [first, second] = phoneRows();
    expect(first?.textContent).toBe(
      'vs JonasMar 14, 2026WonC50 Giuoco PianoWhite',
    );
    expect(second?.textContent).toBe(
      `vs Aiste${g.row.unknownDate}LostC50 Giuoco PianoBlack`,
    );
  });

  it('draws the result as a stripe in its colour, dashed when unfinished', () => {
    show(
      [
        game({}),
        LOST_AS_BLACK,
        game({ id: 'g3', outcome: 'draw', result: '1/2-1/2' }),
        game({ id: 'g4', outcome: 'unknown', result: '*' }),
      ],
      4,
    );
    expect(phoneRows().map((row) => stripeOf(row))).toEqual([
      'border-l-success',
      'border-l-error',
      'border-l-border-strong',
      'border-dashed border-l-border-strong',
    ]);
  });

  it('labels a draw and an unfinished game in words', () => {
    show(
      [
        game({ id: 'g3', outcome: 'draw', result: '1/2-1/2' }),
        game({ id: 'g4', outcome: 'unknown', result: '*' }),
      ],
      2,
    );
    const [draw, unfinished] = phoneRows();
    expect(
      within(draw ?? document.body).getByText(g.outcome.draw),
    ).toBeDefined();
    expect(
      within(unfinished ?? document.body).getByText(g.outcome.unknown),
    ).toBeDefined();
  });
});

/** The stripe classes of a row: its left border's colour and style. */
function stripeOf(row: HTMLElement): string {
  return row.className
    .split(' ')
    .filter((name) => name.startsWith('border-l-') || name === 'border-dashed')
    .filter((name) => name !== 'border-l-4')
    .join(' ');
}

describe('GamesList table (#484)', () => {
  it('heads the columns: result, date, opponent, opening, side, event', () => {
    show([game({})], 1);
    expect(
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      g.table.result,
      g.table.date,
      g.table.opponent,
      g.table.opening,
      g.table.side,
      g.table.event,
    ]);
  });

  it('fills a row per game, the opponent linking to it', () => {
    show([game({}), LOST_AS_BLACK], 2);
    expect(
      tableRows().map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      [
        'Won',
        'Mar 14, 2026',
        'Jonas',
        'C50 Giuoco Piano',
        'White',
        'Club night',
      ],
      [
        'Lost',
        g.row.unknownDate,
        'Aiste',
        'C50 Giuoco Piano',
        'Black',
        'Rapid',
      ],
    ]);
    expect(
      within(tableRows()[1] ?? document.body)
        .getByRole('link', { name: 'Aiste' })
        .getAttribute('href'),
    ).toBe('/games/g2');
  });

  it('stripes the result cell as the phone row is', () => {
    show([LOST_AS_BLACK], 1);
    const cell = within(tableRows()[0] ?? document.body).getAllByRole(
      'cell',
    )[0];
    expect(stripeOf(cell ?? document.body)).toBe('border-l-error');
  });
});

describe('GamesList with nothing to show (#434, #484)', () => {
  it('explains the section and offers the Add games sheet when there are none', () => {
    show([], 0);
    expect(screen.getByText(g.empty)).toBeDefined();
    expect(screen.getByRole('button', { name: g.add })).toBeDefined();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it.each([
    [{ ...ALL_GAMES, side: 'white' }],
    [{ ...ALL_GAMES, q: 'nobody' }],
    [{ ...ALL_GAMES, opening: 'Italian Game' }],
  ] as const)(
    'says nothing matches, without Add games, under a search or filter (%j)',
    (query) => {
      show([], 0, query);
      expect(screen.getByText(g.noneMatch)).toBeDefined();
      expect(screen.queryByRole('button', { name: g.add })).toBeNull();
    },
  );
});

describe('GamesList Show more (#434)', () => {
  it('asks for the next page, keeping the query, while more remain', () => {
    show([game({})], 30, { ...ALL_GAMES, q: 'Jonas', side: 'white' });
    expect(
      screen.getByRole('link', { name: g.more }).getAttribute('href'),
    ).toBe('/games?q=Jonas&side=white&page=2');
  });

  it('is gone once everything is shown', () => {
    show([game({})], 1);
    expect(screen.queryByRole('link', { name: g.more })).toBeNull();
  });
});
