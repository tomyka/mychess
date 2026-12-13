import { fireEvent, render, screen, within } from '@testing-library/react';
import type { GameSpeed } from '@mychess/chess';
import { broadcastMonthSchema, fideIdSchema } from '@mychess/domain';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { SearchSnapshot } from '../../server/fide-search';
import { FoundGames } from './found-games';

const f = MESSAGES.games.filters;
const sp = MESSAGES.games.speed;

type Game = SearchSnapshot['games'][number];

const game = (n: number, speed: GameSpeed): Game => ({
  url: `https://lichess.org/broadcast/synthetic/round-1/abc/game${String(n)}`,
  source: { kind: 'month', month: broadcastMonthSchema.parse('2026-10') },
  official: true,
  date: `2026-10-${String(10 + n)}`,
  event: 'Synthetic Open 2026',
  eco: 'B12',
  opening: 'Caro-Kann Defense: Advance Variation',
  speed,
  colour: 'white',
  opponent: {
    name: `Opponent ${String(n)}`,
    fideId: fideIdSchema.parse(90_000_000 + n),
  },
  outcome: 'win',
});

const GAMES = [game(1, 'classical'), game(2, 'blitz'), game(3, 'classical')];

function show(games: readonly Game[] = GAMES): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <FoundGames games={games} />
    </NextIntlClientProvider>,
  );
}

const speedFilter = (): HTMLSelectElement => {
  const select = screen.getByRole('combobox', { name: f.speed });
  if (!(select instanceof HTMLSelectElement)) throw new Error('no select');
  return select;
};

/** The opponents listed, as their names read. */
const opponents = (): string[] =>
  screen
    .getAllByRole('listitem')
    .map((li) => within(li).getByText(/^vs /).textContent);

describe('the found games speed filter (R-313)', () => {
  it('offers All, then the speeds of the games found, fastest first', () => {
    show();
    expect(
      Array.from(speedFilter().options, (option) => option.textContent),
    ).toEqual([f.all, sp.blitz, sp.classical]);
    expect(speedFilter().value).toBe('');
  });

  it('shows every game under All', () => {
    show();
    expect(opponents()).toHaveLength(3);
  });

  it('shows only the games of the speed chosen, and all again under All', () => {
    show();
    fireEvent.change(speedFilter(), { target: { value: 'blitz' } });
    expect(opponents()).toEqual(['vs Opponent 2 (FIDE 90000002)']);
    fireEvent.change(speedFilter(), { target: { value: 'classical' } });
    expect(opponents()).toEqual([
      'vs Opponent 3 (FIDE 90000003)',
      'vs Opponent 1 (FIDE 90000001)',
    ]);
    fireEvent.change(speedFilter(), { target: { value: '' } });
    expect(opponents()).toHaveLength(3);
  });

  it('counts the groups over the games shown', () => {
    show();
    fireEvent.change(speedFilter(), { target: { value: 'classical' } });
    expect(screen.getByText('2 games · 2 won, 0 drawn, 0 lost')).toBeDefined();
  });

  it('shows each game its speed icon', () => {
    show();
    expect(screen.getAllByRole('img', { name: sp.classical })).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: sp.blitz })).toHaveLength(1);
  });
});
