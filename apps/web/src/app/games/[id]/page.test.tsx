import { gamePositions } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { GameView } from '../../../server/imported-games';
import GamePage from './page';

const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  myGame: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  notFound: vi.fn<() => never>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/imported-games', () => ({ myGame: server.myGame }));
vi.mock('next/navigation', () => ({
  notFound: server.notFound,
  usePathname: () => `/games/${ID}`,
}));
vi.mock('./game-viewer', () => ({
  GameViewer: (props: { positions: unknown[]; orientation: string }) => (
    <p data-testid="viewer">{`${String(props.positions.length)} ${props.orientation}`}</p>
  ),
}));
vi.mock('./game-actions', () => ({
  GameActions: (props: { id: string; side: string }) => (
    <p data-testid="actions">{`${props.id} ${props.side}`}</p>
  ),
}));

const GAME: GameView = {
  id: ID,
  source: 'pgn',
  white: 'Rokas',
  black: 'Ona',
  result: '1-0',
  playedOn: '2026-11-03',
  event: 'Club night',
  eco: 'C20',
  opening: 'Kings Pawn Game',
  side: 'black',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  outcome: 'loss',
  pgn: '1. e4 e5 1-0',
  positions: gamePositions(['e4', 'e5']),
};

beforeEach(() => {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
  server.myGame.mockReset().mockResolvedValue(GAME);
  server.notFound.mockReset().mockImplementation(() => {
    throw new Error('NEXT_NOT_FOUND');
  });
});

async function open(): Promise<void> {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      {await GamePage({ params: Promise.resolve({ id: ID }) })}
    </NextIntlClientProvider>,
  );
}

describe('the game page (#434)', () => {
  it('loads the game of the session account by id', async () => {
    await open();
    expect(server.myGame).toHaveBeenCalledExactlyOnceWith({ id: 'rokas' }, ID);
  });

  it('is a 404 for a game that is not the players', async () => {
    server.myGame.mockResolvedValue(null);
    await expect(
      GamePage({ params: Promise.resolve({ id: ID }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(server.notFound).toHaveBeenCalledOnce();
  });

  it('does not render for an account the session refuses', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(
      GamePage({ params: Promise.resolve({ id: ID }) }),
    ).rejects.toThrow('redirect');
    expect(server.myGame).not.toHaveBeenCalled();
  });

  it('titles the players and shows the date, event, opening and outcome', async () => {
    await open();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Rokas vs Ona' }),
    ).toBeDefined();
    expect(screen.getByText(/Nov 3, 2026/)).toBeDefined();
    expect(screen.getByText(/Club night/)).toBeDefined();
    expect(screen.getByText(/Kings Pawn Game/)).toBeDefined();
    expect(screen.getByText(MESSAGES.games.outcome.loss)).toBeDefined();
    expect(
      screen.getByRole('link', { name: /My games/ }).getAttribute('href'),
    ).toBe('/games');
  });

  it('says the date is unknown when the game has none', async () => {
    server.myGame.mockResolvedValue({ ...GAME, playedOn: null });
    await open();
    expect(
      screen.getByText(new RegExp(MESSAGES.games.row.unknownDate)),
    ).toBeDefined();
  });

  it('gives the viewer the positions and the player side, the actions the id and side', async () => {
    await open();
    expect(screen.getByTestId('viewer').textContent).toBe('3 black');
    expect(screen.getByTestId('actions').textContent).toBe(`${ID} black`);
  });
});
