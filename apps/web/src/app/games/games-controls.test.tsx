import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import { ALL_GAMES, GAMES_SEARCH_MAX, type GamesQuery } from '../../lib/routes';
import { GamesControls } from './games-controls';

const router = vi.hoisted(() => ({ push: vi.fn<(path: string) => void>() }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));

const f = MESSAGES.games.filters;
const s = MESSAGES.games.search;

const FAMILIES = [
  { family: 'Italian Game', games: 2 },
  { family: 'Sicilian Defense', games: 5 },
];

beforeEach(() => {
  router.push.mockReset();
});

const SPEEDS = ['blitz', 'classical', 'unknown'] as const;

function show(query: GamesQuery = ALL_GAMES): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GamesControls query={query} families={FAMILIES} speeds={SPEEDS} />
    </NextIntlClientProvider>,
  );
}

const sp = MESSAGES.games.speed;

const searchBox = (): HTMLInputElement => {
  const box = within(screen.getByRole('search', { name: s.label })).getByRole(
    'searchbox',
  );
  if (!(box instanceof HTMLInputElement)) throw new Error('no search box');
  return box;
};

/** The inline filters (from md): the one form that is not a search. */
const inline = () =>
  within(
    screen
      .getAllByRole('combobox', { name: f.side })
      .map((select) => select.closest('form'))
      .find((form) => form !== null) ?? document.body,
  );

/** The value of the inline filter `name`. */
const value = (name: string): string => {
  const select = inline().getByRole('combobox', { name });
  if (!(select instanceof HTMLSelectElement)) throw new Error('no select');
  return select.value;
};

describe('GamesControls search (#484)', () => {
  it('shows the current search, at most the longest length', () => {
    show({ ...ALL_GAMES, q: 'najdorf' });
    expect(searchBox().value).toBe('najdorf');
    expect(searchBox().maxLength).toBe(GAMES_SEARCH_MAX);
    expect(searchBox().name).toBe('q');
  });

  it('goes to the search, keeping the filters, at the first page', () => {
    show({ ...ALL_GAMES, side: 'black', page: 2 });
    fireEvent.change(searchBox(), { target: { value: 'Jonas' } });
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    expect(router.push).toHaveBeenCalledWith('/games?q=Jonas&side=black');
  });

  it('is a GET to My games before the script runs', () => {
    show();
    const form = screen.getByRole('search');
    expect(form.getAttribute('action')).toBe('/games');
    expect(form.getAttribute('method')).toBe('get');
  });
});

describe('GamesControls inline filters (#484)', () => {
  it('offers All, then the sides, the results, where played and the families with their counts', () => {
    show();
    const options = (name: string): (string | null)[] =>
      Array.from(
        inline().getByRole('combobox', { name }).querySelectorAll('option'),
        (option) => option.textContent,
      );
    expect(options(f.side)).toEqual([f.all, f.white, f.black]);
    expect(options(f.result)).toEqual([f.all, f.win, f.draw, f.loss]);
    expect(options(f.played)).toEqual([f.all, f.online, f.otb]);
    expect(options(f.speed)).toEqual([
      f.all,
      sp.blitz,
      sp.classical,
      sp.unknown,
    ]);
    expect(options(f.opening)).toEqual([
      f.allOpenings,
      'Italian Game (2)',
      'Sicilian Defense (5)',
    ]);
  });

  it('shows the filters set', () => {
    show({
      ...ALL_GAMES,
      side: 'white',
      outcome: 'loss',
      played: 'online',
      speed: 'classical',
      opening: 'Italian Game',
    });
    expect([
      value(f.side),
      value(f.result),
      value(f.played),
      value(f.speed),
      value(f.opening),
    ]).toEqual(['white', 'loss', 'online', 'classical', 'Italian Game']);
  });

  it('filters by speed (R-313)', () => {
    show({ ...ALL_GAMES, played: 'otb' });
    fireEvent.change(inline().getByRole('combobox', { name: f.speed }), {
      target: { value: 'blitz' },
    });
    expect(router.push).toHaveBeenCalledWith('/games?played=otb&speed=blitz');
  });

  it('keeps a speed set in the address among the choices, though no game has it', () => {
    show({ ...ALL_GAMES, speed: 'bullet' });
    expect(value(f.speed)).toBe('bullet');
    expect(
      inline().getByRole('option', { name: sp.bullet, selected: true }),
    ).toBeDefined();
  });

  it('applies a change at once, keeping the search', () => {
    show({ ...ALL_GAMES, q: 'B90' });
    fireEvent.change(inline().getByRole('combobox', { name: f.opening }), {
      target: { value: 'Sicilian Defense' },
    });
    expect(router.push).toHaveBeenCalledWith(
      '/games?q=B90&opening=Sicilian+Defense',
    );
  });

  it('filters by where the game was played (#486)', () => {
    show({ ...ALL_GAMES, side: 'black' });
    fireEvent.change(inline().getByRole('combobox', { name: f.played }), {
      target: { value: 'otb' },
    });
    expect(router.push).toHaveBeenCalledWith('/games?side=black&played=otb');
  });
});

describe('GamesControls filter sheet (#484)', () => {
  it('counts the filters set on its button', () => {
    show({ ...ALL_GAMES, side: 'white', outcome: 'win' });
    expect(
      screen.getByRole('button', {
        name: f.buttonActive.replace('{count}', '2'),
      }),
    ).toBeDefined();
  });

  it('counts the speed with the others (R-313)', () => {
    show({ ...ALL_GAMES, side: 'white', speed: 'blitz' });
    expect(
      screen.getByRole('button', {
        name: f.buttonActive.replace('{count}', '2'),
      }),
    ).toBeDefined();
  });

  it('offers the speed in the sheet too (R-313)', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: f.button }));
    const sheet = within(screen.getByRole('dialog', { name: f.title }));
    fireEvent.change(sheet.getByRole('combobox', { name: f.speed }), {
      target: { value: 'unknown' },
    });
    fireEvent.click(sheet.getByRole('button', { name: f.apply }));
    expect(router.push).toHaveBeenCalledWith('/games?speed=unknown');
  });

  it('says Filters alone with none set, the search aside', () => {
    show({ ...ALL_GAMES, q: 'x' });
    expect(screen.getByRole('button', { name: f.button })).toBeDefined();
  });

  it('applies its choices on Show games and closes', () => {
    show({ ...ALL_GAMES, q: 'Jonas' });
    fireEvent.click(screen.getByRole('button', { name: f.button }));
    const sheet = within(screen.getByRole('dialog', { name: f.title }));
    fireEvent.change(sheet.getByRole('combobox', { name: f.result }), {
      target: { value: 'draw' },
    });
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole('button', { name: f.apply }));
    expect(router.push).toHaveBeenCalledWith('/games?q=Jonas&result=draw');
    expect(screen.queryByRole('dialog', { name: f.title })).toBeNull();
  });

  it('closes on Close without applying', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: f.button }));
    const sheet = within(screen.getByRole('dialog', { name: f.title }));
    fireEvent.click(sheet.getByRole('button', { name: f.close }));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: f.title })).toBeNull();
  });
});
