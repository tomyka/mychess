import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteGameAction, flipGameSideAction } from './actions';

const ACCOUNT = { id: 'rokas', displayName: 'Rokas' };
const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  flip: vi.fn<(account: unknown, id: string) => Promise<boolean>>(),
  remove: vi.fn<(account: unknown, id: string) => Promise<boolean>>(),
  notFound: vi.fn<() => never>(),
  redirect: vi.fn<(to: string) => void>(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/imported-games', () => ({
  flipGameSide: server.flip,
  removeGame: server.remove,
}));
vi.mock('next/navigation', () => ({
  notFound: server.notFound,
  redirect: server.redirect,
}));

beforeEach(() => {
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.flip.mockReset().mockResolvedValue(true);
  server.remove.mockReset().mockResolvedValue(true);
  server.redirect.mockReset();
  server.notFound.mockReset().mockImplementation(() => {
    throw new Error('NEXT_NOT_FOUND');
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
