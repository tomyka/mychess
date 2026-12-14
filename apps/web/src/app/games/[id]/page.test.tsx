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
  analysis: vi.fn<(account: unknown, game: unknown) => Promise<unknown>>(),
  notFound: vi.fn<() => never>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/imported-games', () => ({ myGame: server.myGame }));
vi.mock('../../../server/game-analysis', () => ({
  myGameAnalysis: server.analysis,
}));
vi.mock('next/navigation', () => ({
  notFound: server.notFound,
  usePathname: () => `/games/${ID}`,
}));
vi.mock('./game-viewer', () => ({
  GameViewer: (props: {
    id: string;
    positions: unknown[];
    orientation: string;
    saved: unknown[] | null;
  }) => (
    <p
      data-testid="viewer"
      data-id={props.id}
      data-saved={props.saved === null ? 'none' : String(props.saved.length)}
    >{`${String(props.positions.length)} ${props.orientation}`}</p>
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
  sourceGameId: null,
  white: 'Rokas',
  black: 'Ona',
  result: '1-0',
  playedOn: '2026-11-03',
  event: 'Club night',
  eco: 'C20',
  opening: 'Kings Pawn Game',
  side: 'black',
  played: 'otb',
  timeControl: null,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  outcome: 'loss',
  pgn: '1. e4 e5 1-0',
  positions: gamePositions(['e4', 'e5']),
};

beforeEach(() => {
  server.account.mockReset().mockResolvedValue({ id: 'rokas' });
  server.myGame.mockReset().mockResolvedValue(GAME);
  server.analysis.mockReset().mockResolvedValue(null);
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

  describe('a saved analysis (R-289)', () => {
    const SAVED = [0, 1, 2].map(() => ({
      score: { kind: 'cp', cp: 0 },
      best: ['g1f3'],
    }));
    const prefetched = (): (string | null)[] =>
      [...document.querySelectorAll('link[rel="prefetch"]')].map((l) =>
        l.getAttribute('href'),
      );

    it("gives the viewer the saved analysis of the session account's own game", async () => {
      server.analysis.mockResolvedValue(SAVED);
      await open();
      expect(server.analysis).toHaveBeenCalledExactlyOnceWith(
        { id: 'rokas' },
        GAME,
      );
      const viewer = screen.getByTestId('viewer');
      expect(viewer.getAttribute('data-saved')).toBe('3');
      expect(viewer.getAttribute('data-id')).toBe(ID);
    });

    it('reads no analysis for a game that is not the players', async () => {
      server.myGame.mockResolvedValue(null);
      await expect(
        GamePage({ params: Promise.resolve({ id: ID }) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
      expect(server.analysis).not.toHaveBeenCalled();
    });

    it('fetches the engine ahead for a game with no saved analysis: the worker and its binary', async () => {
      await open();
      expect(screen.getByTestId('viewer').getAttribute('data-saved')).toBe(
        'none',
      );
      expect(prefetched()).toEqual([
        '/engine/stockfish-19.0.1/stockfish-19-lite-single.js',
        '/engine/stockfish-19.0.1/stockfish-19-lite-single.wasm',
      ]);
    });

    it('fetches nothing ahead for a game whose analysis is saved', async () => {
      server.analysis.mockResolvedValue(SAVED);
      await open();
      expect(prefetched()).toEqual([]);
    });
  });

  describe('Open on Lichess (#435)', () => {
    const lichess = (sourceGameId: string | null): GameView => ({
      ...GAME,
      source: 'lichess',
      sourceGameId,
    });
    const link = (): HTMLElement | null =>
      screen.queryByRole('link', { name: /Open on Lichess/ });

    it('links a Lichess game to its page, in a new tab', async () => {
      server.myGame.mockResolvedValue(lichess('AbCd1234'));
      await open();
      const a = link();
      expect(a?.getAttribute('href')).toBe('https://lichess.org/AbCd1234');
      expect(a?.getAttribute('target')).toBe('_blank');
      expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a?.textContent).toContain(MESSAGES.fide.newTab);
    });

    it('has no link for an upload', async () => {
      server.myGame.mockResolvedValue({ ...GAME, sourceGameId: 'AbCd1234' });
      await open();
      expect(link()).toBeNull();
    });

    it('has no link for a Lichess game without an id', async () => {
      server.myGame.mockResolvedValue(lichess(null));
      await open();
      expect(link()).toBeNull();
    });

    it('has no link for an id the address rule refuses', async () => {
      server.myGame.mockResolvedValue(lichess('x?evil=1'));
      await open();
      expect(link()).toBeNull();
    });
  });

  describe('Open on Chess.com (#436)', () => {
    const URL = 'https://www.chess.com/game/live/123456789';
    const chesscom = (sourceGameId: string | null): GameView => ({
      ...GAME,
      source: 'chesscom',
      sourceGameId,
    });
    const link = (): HTMLElement | null =>
      screen.queryByRole('link', { name: /Open on Chess.com/ });

    it('links a Chess.com game to its page, in a new tab', async () => {
      server.myGame.mockResolvedValue(chesscom(URL));
      await open();
      const a = link();
      expect(a?.getAttribute('href')).toBe(URL);
      expect(a?.getAttribute('target')).toBe('_blank');
      expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(
        screen.queryByRole('link', { name: /Open on Lichess/ }),
      ).toBeNull();
    });

    it('has no link for a Chess.com game without an id', async () => {
      server.myGame.mockResolvedValue(chesscom(null));
      await open();
      expect(link()).toBeNull();
    });

    it('has no link for an address off chess.com', async () => {
      server.myGame.mockResolvedValue(chesscom('https://evil.example/game/1'));
      await open();
      expect(link()).toBeNull();
    });
  });
});
