import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { AddGamesSummary } from '../../../server/imported-games';
import { ImportSummary } from './import-summary';

const i = MESSAGES.games.import;

const SUMMARY: AddGamesSummary = {
  added: 3,
  duplicates: 1,
  notStored: [
    { game: 2, players: null, reason: 'pgn.illegalMove' },
    {
      game: 4,
      players: { white: 'Rokas', black: 'Jonas' },
      reason: 'game.sideUnknown',
    },
    {
      game: 5,
      players: { white: 'A', black: 'B' },
      reason: 'games.limitReached',
      limit: 500,
    },
  ],
  slotsLeft: 12,
};

function renderSummary(
  summary: AddGamesSummary,
  onMore: () => void = () => undefined,
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ImportSummary summary={summary} onMore={onMore} />
    </NextIntlClientProvider>,
  );
}

describe('the add games summary', () => {
  it('announces the result with the added and already stored counts', () => {
    renderSummary(SUMMARY);
    const region = screen.getByRole('region', { name: i.summaryTitle });
    expect(within(region).getByText('3 games added')).toBeDefined();
    expect(within(region).getByText('1 game was already stored')).toBeDefined();
    expect(within(region).getByRole('status')).toBeDefined();
  });

  it('lists each game not stored with its number, players and reason', () => {
    renderSummary(SUMMARY);
    const list = screen.getByRole('list', { name: i.notStoredTitle });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Game 2: illegal move',
      'Game 4, Rokas vs Jonas: Could not tell which side you were. Add it again choosing White or Black.',
      'Game 5, A vs B: Your game limit (500) is reached. Delete games to make room.',
    ]);
  });

  it('hides the not stored list when every game was stored or known', () => {
    renderSummary({ ...SUMMARY, notStored: [] });
    expect(screen.queryByText(i.notStoredTitle)).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('says how many more games can be stored,', () => {
    renderSummary(SUMMARY);
    expect(screen.getByText('You can store 12 more games.')).toBeDefined();
  });

  it('says one more game in the singular', () => {
    renderSummary({ ...SUMMARY, slotsLeft: 1 });
    expect(screen.getByText('You can store 1 more game.')).toBeDefined();
  });

  it('links to My games and resets the form with Add more', () => {
    const onMore = vi.fn();
    renderSummary(SUMMARY, onMore);
    expect(
      screen.getByRole('link', { name: i.view }).getAttribute('href'),
    ).toBe('/games');
    fireEvent.click(screen.getByRole('button', { name: i.more }));
    expect(onMore).toHaveBeenCalledOnce();
  });

  it('shows no buttons without an Add more handler', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <ImportSummary summary={SUMMARY} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('3 games added')).toBeDefined();
    expect(screen.queryByRole('link', { name: i.view })).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
