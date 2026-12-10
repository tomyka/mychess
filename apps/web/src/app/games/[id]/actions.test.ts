import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteGameAction,
  flipGameSideAction,
  saveGameAnalysisAction,
  switchGamePlayedAction,
} from './actions';

const ACCOUNT = { id: 'rokas', displayName: 'Rokas' };
const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';
const GAME = { id: ID, positions: [] };
const EVALUATIONS = [{ score: { kind: 'cp', cp: 0 }, best: [] }];

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  flip: vi.fn<(account: unknown, id: string) => Promise<boolean>>(),
  played: vi.fn<(account: unknown, id: string) => Promise<boolean>>(),
  remove: vi.fn<(account: unknown, id: string) => Promise<boolean>>(),
  myGame: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  count: vi.fn<(account: unknown, now: Date) => Promise<unknown>>(),
  saveAnalysis:
    vi.fn<(account: unknown, submission: unknown) => Promise<unknown>>(),
  notFound: vi.fn<() => never>(),
  redirect: vi.fn<(to: string) => void>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/imported-games', () => ({
  flipGameSide: server.flip,
  myGame: server.myGame,
  removeGame: server.remove,
  switchGamePlayed: server.played,
}));
vi.mock('../../../server/game-analysis', () => ({
  countAnalysisSave: server.count,
  saveMyGameAnalysis: server.saveAnalysis,
}));
vi.mock('next/navigation', () => ({
  notFound: server.notFound,
  redirect: server.redirect,
}));

beforeEach(() => {
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.flip.mockReset().mockResolvedValue(true);
  server.played.mockReset().mockResolvedValue(true);
  server.remove.mockReset().mockResolvedValue(true);
  server.myGame.mockReset().mockResolvedValue(GAME);
  server.count.mockReset().mockResolvedValue({ ok: true, value: undefined });
  server.saveAnalysis
    .mockReset()
    .mockResolvedValue({ ok: true, value: undefined });
  server.redirect.mockReset();
  server.notFound.mockReset().mockImplementation(() => {
    throw new Error('NEXT_NOT_FOUND');
  });
});

describe('switchGamePlayedAction (#486)', () => {
  it('switches the game for the session account', async () => {
    await switchGamePlayedAction(ID);
    expect(server.played).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ID);
    expect(server.notFound).not.toHaveBeenCalled();
  });

  it('is a 404 when the game is not the player', async () => {
    server.played.mockResolvedValue(false);
    await expect(switchGamePlayedAction(ID)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is a 404 for an id that is not a uuid, without asking the use case', async () => {
    await expect(switchGamePlayedAction('nope')).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(server.played).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out request', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(switchGamePlayedAction(ID)).rejects.toThrow('redirect');
    expect(server.played).not.toHaveBeenCalled();
  });
});

describe('flipGameSideAction', () => {
  it('flips the game for the session account', async () => {
    await flipGameSideAction(ID);
    expect(server.flip).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ID);
    expect(server.notFound).not.toHaveBeenCalled();
  });

  it('is a 404 when the game is not the player', async () => {
    server.flip.mockResolvedValue(false);
    await expect(flipGameSideAction(ID)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is a 404 for an id that is not a uuid, without asking the use case', async () => {
    await expect(flipGameSideAction('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(server.flip).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out request', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(flipGameSideAction(ID)).rejects.toThrow('redirect');
    expect(server.flip).not.toHaveBeenCalled();
  });
});

describe('deleteGameAction', () => {
  it('removes the game for the session account and goes to My games', async () => {
    await deleteGameAction(ID);
    expect(server.remove).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ID);
    expect(server.redirect).toHaveBeenCalledExactlyOnceWith('/games');
  });

  it('is a 404 and does not redirect when the game is not the players', async () => {
    server.remove.mockResolvedValue(false);
    await expect(deleteGameAction(ID)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(server.redirect).not.toHaveBeenCalled();
  });

  it('is a 404 for an id that is not a uuid, without asking the use case', async () => {
    await expect(deleteGameAction('nope')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(server.remove).not.toHaveBeenCalled();
    expect(server.redirect).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out request', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(deleteGameAction(ID)).rejects.toThrow('redirect');
    expect(server.remove).not.toHaveBeenCalled();
  });
});

describe('saveGameAnalysisAction (R-289, R-291, R-293)', () => {
  it("counts the attempt, then hands the body, the session account's game and the server's engine to the use case", async () => {
    expect(await saveGameAnalysisAction(ID, EVALUATIONS)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(server.count).toHaveBeenCalledOnce();
    const [counted, at] = server.count.mock.calls[0] ?? [];
    expect(counted).toBe(ACCOUNT);
    expect(at).toBeInstanceOf(Date);
    expect(server.myGame).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ID);
    expect(server.saveAnalysis).toHaveBeenCalledExactlyOnceWith(ACCOUNT, {
      game: GAME,
      evaluations: EVALUATIONS,
      engine: 'stockfish-19.0.1-lite',
      now: at,
    });
  });

  it('over the limit answers tooManySaves without loading the game or reading the body', async () => {
    server.count.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
    expect(await saveGameAnalysisAction(ID, EVALUATIONS)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
    expect(server.myGame).not.toHaveBeenCalled();
    expect(server.saveAnalysis).not.toHaveBeenCalled();
  });

  it('counts an attempt with an id that is not a uuid', async () => {
    await expect(saveGameAnalysisAction('nope', EVALUATIONS)).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(server.count).toHaveBeenCalledOnce();
    expect(server.myGame).not.toHaveBeenCalled();
  });

  it("answers the use case's refusal", async () => {
    server.saveAnalysis.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await saveGameAnalysisAction(ID, EVALUATIONS)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
  });

  it('is a 404 for a game that is not the players, saving nothing', async () => {
    server.myGame.mockResolvedValue(null);
    await expect(saveGameAnalysisAction(ID, EVALUATIONS)).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(server.saveAnalysis).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out request, not even count it', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(saveGameAnalysisAction(ID, EVALUATIONS)).rejects.toThrow(
      'redirect',
    );
    expect(server.count).not.toHaveBeenCalled();
    expect(server.myGame).not.toHaveBeenCalled();
  });
});
