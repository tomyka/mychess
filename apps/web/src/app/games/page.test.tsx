import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { LinkedSource } from './add-games-sheet';
import MyGamesPage from './page';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  myGames: vi.fn<(account: unknown, query: unknown) => Promise<unknown>>(),
  families: vi.fn<(account: unknown) => Promise<unknown>>(),
  speeds: vi.fn<(account: unknown) => Promise<unknown>>(),
  lichess: vi.fn<() => Promise<string | null>>(),
  syncedAt: vi.fn<(account: unknown) => Promise<Date | null>>(),
  chesscom: vi.fn<(account: unknown) => Promise<boolean>>(),
  chesscomAt: vi.fn<(account: unknown) => Promise<Date | null>>(),
}));

vi.mock('../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../server/imported-games', () => ({
  myGames: server.myGames,
  gameFamilies: server.families,
  myGameSpeeds: server.speeds,
}));
vi.mock('../../server/lichess-games', () => ({
  lichessSyncedAt: server.syncedAt,
}));
vi.mock('../../server/chesscom-games', () => ({
  chesscomLinked: server.chesscom,
  chesscomSyncedAt: server.chesscomAt,
}));
vi.mock('../../server/provider-links', () => ({
  lichessUsername: server.lichess,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/games',
}));
vi.mock('./add-games-sheet', () => ({
  AddGamesSheet: (props: { lichess: LinkedSource; chesscom: LinkedSource }) => (
    <p data-testid="add-games">
      {JSON.stringify({
        linked: props.lichess.linked,
        syncedAt: props.lichess.synced.syncedAt,
        chesscom: {
          linked: props.chesscom.linked,
          syncedAt: props.chesscom.synced.syncedAt,
        },
      })}
    </p>
  ),
}));

const g = MESSAGES.games;

const ACCOUNT = { id: 'rokas' };

const ROW = {
  id: 'g1',
  source: 'pgn',
  white: 'Rokas',
  black: 'Jonas',
  result: '1-0',
  playedOn: '2026-03-14',
  event: 'Club night',
  eco: 'C50',
  opening: 'Italian Game',
  side: 'white',
  createdAt: new Date('2026-03-15T10:00:00Z'),
  outcome: 'win',
};

beforeEach(() => {
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.myGames.mockReset().mockResolvedValue({ games: [ROW], total: 1 });
  server.families
    .mockReset()
    .mockResolvedValue([{ family: 'Italian Game', games: 1 }]);
  server.speeds.mockReset().mockResolvedValue(['blitz']);
  server.lichess.mockReset().mockResolvedValue(null);
  server.syncedAt.mockReset().mockResolvedValue(null);
  server.chesscom.mockReset().mockResolvedValue(false);
  server.chesscomAt.mockReset().mockResolvedValue(null);
});

async function open(params: Record<string, string>): Promise<void> {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {await MyGamesPage({ searchParams: Promise.resolve(params) })}
    </NextIntlClientProvider>,
  );
}

describe('the My games page (#434, #484)', () => {
  it('signs in, reads the query from the URL and asks for those games', async () => {
    await open({
      side: 'black',
      result: 'draw',
      q: 'Jonas',
      opening: 'Italian Game',
      played: 'online',
      speed: 'rapid',
      page: '2',
    });
    expect(server.account).toHaveBeenCalledOnce();
    expect(server.myGames).toHaveBeenCalledWith(ACCOUNT, {
      side: 'black',
      outcome: 'draw',
      q: 'Jonas',
      opening: 'Italian Game',
      played: 'online',
      speed: 'rapid',
      page: 2,
    });
    expect(server.families).toHaveBeenCalledWith(ACCOUNT);
    expect(server.speeds).toHaveBeenCalledWith(ACCOUNT);
    expect(server.syncedAt).toHaveBeenCalledWith(ACCOUNT);
  });

  it('shows the Games title, no switch to another part (R-309), the search, the count and the rows', async () => {
    await open({});
    expect(
      screen.getByRole('heading', { level: 1, name: g.title }),
    ).toBeDefined();
    expect(screen.queryByRole('link', { name: g.mine })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Opponents' })).toBeNull();
    expect(screen.getByRole('search', { name: g.search.label })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('1 of 1 games');
    expect(screen.getByRole('link', { name: /vs Jonas/ })).toBeDefined();
    expect(screen.queryByText(g.empty)).toBeNull();
  });

  it('offers the opening families in the filters', async () => {
    await open({});
    expect(
      screen.getAllByRole('option', { name: 'Italian Game (1)' }).length,
    ).toBeGreaterThan(0);
  });

  it("offers the speeds of the player's games in the filters (R-313)", async () => {
    await open({});
    const speeds = screen.getAllByRole('combobox', { name: g.filters.speed });
    expect(
      Array.from(
        speeds[0]?.querySelectorAll('option') ?? [],
        (o) => o.textContent,
      ),
    ).toEqual([g.filters.all, g.speed.blitz]);
  });

  it('puts Add games in the title row, with Lichess linked and its last sync', async () => {
    server.lichess.mockResolvedValue('rokas_chess');
    server.syncedAt.mockResolvedValue(new Date('2026-12-10T10:00:00Z'));
    await open({});
    expect(JSON.parse(screen.getByTestId('add-games').textContent)).toEqual({
      linked: true,
      syncedAt: '2026-12-10T10:00:00.000Z',
      chesscom: { linked: false, syncedAt: null },
    });
  });

  it('tells Add games that Chess.com is linked, and its own last sync (#436)', async () => {
    server.chesscom.mockResolvedValue(true);
    server.chesscomAt.mockResolvedValue(new Date('2026-12-09T08:00:00Z'));
    await open({});
    expect(JSON.parse(screen.getByTestId('add-games').textContent)).toEqual({
      linked: false,
      syncedAt: null,
      chesscom: { linked: true, syncedAt: '2026-12-09T08:00:00.000Z' },
    });
    expect(server.chesscom).toHaveBeenCalledWith(ACCOUNT);
    expect(server.chesscomAt).toHaveBeenCalledWith(ACCOUNT);
  });

  it('tells Add games that Lichess is not linked and never synced', async () => {
    await open({});
    expect(JSON.parse(screen.getByTestId('add-games').textContent)).toEqual({
      linked: false,
      syncedAt: null,
      chesscom: { linked: false, syncedAt: null },
    });
  });

  it('with no game at all, shows the explanation and Add games, no controls', async () => {
    server.myGames.mockResolvedValue({ games: [], total: 0 });
    server.families.mockResolvedValue([]);
    await open({});
    expect(screen.getByText(g.empty)).toBeDefined();
    // Add games stays in the title row, so a first sync keeps its sheet.
    expect(screen.getByTestId('add-games')).toBeDefined();
    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps the controls when a search matches nothing', async () => {
    server.myGames.mockResolvedValue({ games: [], total: 0 });
    await open({ q: 'nobody' });
    expect(screen.getByText(g.noneMatch)).toBeDefined();
    expect(screen.getByRole('search')).toBeDefined();
    expect(screen.getByTestId('add-games')).toBeDefined();
  });

  it('does not render for an account the session refuses', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(
      MyGamesPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('redirect');
  });
});
