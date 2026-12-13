import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { ALL_GAMES, type GamesQuery } from '../../lib/routes';
import type { GameRow } from '../../server/imported-games';
import { GamesList } from './games-list';
import { SPEED_ICON } from '../speed-icon';

const g = MESSAGES.games;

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
  played: 'otb',
  timeControl: '5400+30',
  createdAt: new Date('2026-03-15T10:00:00Z'),
  outcome: 'win',
  speed: 'classical',
  ...over,
});

const LOST_AS_BLACK = game({
  id: 'g2',
  played: 'online',
  timeControl: '180+2',
  speed: 'blitz',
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
      <GamesList games={games} total={total} query={query} />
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

  it('shows the speed, the opponent and the date, then the result word and the opening (R-312)', () => {
    show([game({}), LOST_AS_BLACK], 2);
    const [first, second] = phoneRows();
    // The speed icon's <title> is its only text; the side is a disc alone.
    expect(first?.textContent).toBe(
      `${g.speed.classical}vs JonasMar 14, 2026WonC50 Giuoco Piano`,
    );
    expect(second?.textContent).toBe(
      `${g.speed.blitz}vs Aiste${g.row.unknownDate}LostC50 Giuoco Piano`,
    );
    expect(first?.textContent).not.toMatch(/OTB|Online/);
  });

  it('names the speed icon and the side disc as images', () => {
    show([game({}), LOST_AS_BLACK], 2);
    const [first, second] = phoneRows();
    const images = (row: HTMLElement | undefined): (string | null)[] =>
      within(row ?? document.body)
        .getAllByRole('img')
        .map((img) => img.getAttribute('aria-label'));
    expect(images(first)).toEqual([g.speed.classical, g.row.asWhite]);
    expect(images(second)).toEqual([g.speed.blitz, g.row.asBlack]);
    expect(
      within(first ?? document.body).getByRole('img', {
        name: g.speed.classical,
      }).tagName,
    ).toBe('svg');
  });

  it.each([
    'bullet',
    'blitz',
    'rapid',
    'classical',
    'correspondence',
    'unknown',
  ] as const)('draws the %s icon under its name', (speed) => {
    show([game({ speed })], 1);
    const icon = within(phoneRows()[0] ?? document.body).getByRole('img', {
      name: g.speed[speed],
    });
    expect(icon.querySelector('title')?.textContent).toBe(g.speed[speed]);
    expect(icon.querySelector('path')?.getAttribute('d')).toBe(
      SPEED_ICON[speed],
    );
  });

  it('marks each row with its result, for the stripe in its colour', () => {
    show(
      [
        game({}),
        LOST_AS_BLACK,
        game({ id: 'g3', outcome: 'draw', result: '1/2-1/2' }),
        game({ id: 'g4', outcome: 'unknown', result: '*' }),
      ],
      4,
    );
    expect(phoneRows().map((row) => row.dataset['outcome'])).toEqual([
      'win',
      'loss',
      'draw',
      'unknown',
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

describe('GamesList table (#484)', () => {
  it('heads the columns: speed, result, date, opponent, opening, side, event', () => {
    show([game({})], 1);
    expect(
      within(screen.getByRole('table'))
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      g.table.speed,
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
        g.speed.classical,
        'Won',
        'Mar 14, 2026',
        'Jonas',
        'C50 Giuoco Piano',
        '',
        'Club night',
      ],
      [
        g.speed.blitz,
        'Lost',
        g.row.unknownDate,
        'Aiste',
        'C50 Giuoco Piano',
        '',
        'Rapid',
      ],
    ]);
    const cells = within(tableRows()[1] ?? document.body).getAllByRole('cell');
    expect(
      within(cells[0] ?? document.body).getByRole('img', {
        name: g.speed.blitz,
      }),
    ).toBeDefined();
    expect(
      within(cells[5] ?? document.body).getByRole('img', {
        name: g.row.asBlack,
      }),
    ).toBeDefined();
    expect(
      within(tableRows()[1] ?? document.body)
        .getByRole('link', { name: 'Aiste' })
        .getAttribute('href'),
    ).toBe('/games/g2');
  });

  it("stripes the row's first cell as the phone row is", () => {
    show([LOST_AS_BLACK], 1);
    const cell = within(tableRows()[0] ?? document.body).getAllByRole(
      'cell',
    )[0];
    expect(cell?.dataset['outcome']).toBe('loss');
  });
});

describe('GamesList with nothing to show (#434, #484)', () => {
  it('explains the section, pointing to Add games, when there are none', () => {
    show([], 0);
    expect(screen.getByText(g.empty)).toBeDefined();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it.each([
    [{ ...ALL_GAMES, side: 'white' }],
    [{ ...ALL_GAMES, q: 'nobody' }],
    [{ ...ALL_GAMES, opening: 'Italian Game' }],
  ] as const)('says nothing matches under a search or filter (%j)', (query) => {
    show([], 0, query);
    expect(screen.getByText(g.noneMatch)).toBeDefined();
    expect(screen.queryByText(g.empty)).toBeNull();
  });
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
