import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import MyGamesPage from './page';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  myGames: vi.fn<(account: unknown, query: unknown) => Promise<unknown>>(),
  lichess: vi.fn<() => Promise<string | null>>(),
}));

vi.mock('../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../server/imported-games', () => ({ myGames: server.myGames }));
vi.mock('../../server/provider-links', () => ({
  lichessUsername: server.lichess,
}));
vi.mock('./import-lichess', () => ({
  ImportLichess: (props: { linked: boolean }) => (
    <p data-testid="import-lichess">{String(props.linked)}</p>
  ),
}));

const g = MESSAGES.games;

beforeEach(() => {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
  server.myGames.mockReset().mockResolvedValue({ games: [], total: 0 });
  server.lichess.mockReset().mockResolvedValue(null);
});

async function open(params: Record<string, string>): Promise<void> {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {await MyGamesPage({ searchParams: Promise.resolve(params) })}
    </NextIntlClientProvider>,
  );
}

describe('the My games page (#434)', () => {
  it('signs in, reads the query from the URL and asks for those games', async () => {
    await open({ side: 'black', result: 'draw', page: '2' });
    expect(server.account).toHaveBeenCalledOnce();
    expect(server.myGames).toHaveBeenCalledWith(
      { id: 'rokas' },
      { side: 'black', outcome: 'draw', page: 2 },
    );
  });

  it('asks for the first page of all games by default', async () => {
    await open({});
    expect(server.myGames).toHaveBeenCalledWith(
      { id: 'rokas' },
      { side: null, outcome: null, page: 1 },
    );
  });

  it('shows the title, the switch, the filters and the empty state with Add games', async () => {
    await open({});
    expect(
      screen.getByRole('heading', { level: 1, name: g.title }),
    ).toBeDefined();
    expect(
      screen.getByRole('link', { name: g.mine }).getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen.getByRole('navigation', { name: g.filters.side }),
    ).toBeDefined();
    expect(screen.getByText(g.empty)).toBeDefined();
    expect(
      screen
        .getAllByRole('link', { name: g.add })
        .map((l) => l.getAttribute('href')),
    ).toContain('/games/import');
  });

  it('tells the Lichess import that Lichess is linked when it is', async () => {
    server.lichess.mockResolvedValue('rokas_chess');
    await open({});
    expect(screen.getByTestId('import-lichess').textContent).toBe('true');
  });

  it('tells it that Lichess is not linked when it is not', async () => {
    await open({});
    expect(screen.getByTestId('import-lichess').textContent).toBe('false');
  });

  it('does not render for an account the session refuses', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(
      MyGamesPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('redirect');
  });
});
