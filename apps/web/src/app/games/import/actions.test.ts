import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddGamesOutcome } from '../../../server/imported-games';
import { addGamesAction } from './actions';

const NOW = new Date('2026-12-01T10:00:00Z');

const ACCOUNT = { id: 'rokas', displayName: 'Rokas' };

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  lichess: vi.fn<() => Promise<string | null>>(),
  names: vi.fn<(account: unknown, lichess: string | null) => string[]>(),
  add: vi.fn<
    (
      account: unknown,
      input: unknown,
      now: Date,
      names: readonly string[],
    ) => Promise<AddGamesOutcome>
  >(),
}));

vi.mock('../../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../../server/provider-links', () => ({
  lichessUsername: server.lichess,
}));
vi.mock('../../../server/imported-games', () => ({
  addGames: server.add,
  ownGameNames: server.names,
}));

const OUTCOME: AddGamesOutcome = {
  ok: true,
  summary: { added: 2, duplicates: 1, notStored: [], slotsLeft: 497 },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.lichess.mockReset().mockResolvedValue('rokasp');
  server.names
    .mockReset()
    .mockImplementation((_account, lichess) => [
      'Rokas',
      ...(lichess === null ? [] : [lichess]),
    ]);
  server.add.mockReset().mockResolvedValue(OUTCOME);
  return () => {
    vi.useRealTimers();
  };
});

describe('addGamesAction', () => {
  it('adds the games for the session account with its names and returns the outcome', async () => {
    const input = { text: '1. e4 *', side: 'auto' };
    expect(await addGamesAction(input)).toBe(OUTCOME);
    expect(server.names).toHaveBeenCalledExactlyOnceWith(ACCOUNT, 'rokasp');
    expect(server.add).toHaveBeenCalledExactlyOnceWith(ACCOUNT, input, NOW, [
      'Rokas',
      'rokasp',
    ]);
  });

  it('goes by the display name alone without a linked Lichess account', async () => {
    server.lichess.mockResolvedValue(null);
    await addGamesAction({ text: 'x', side: 'black' });
    expect(server.names).toHaveBeenCalledExactlyOnceWith(ACCOUNT, null);
    expect(server.add).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      { text: 'x', side: 'black' },
      NOW,
      ['Rokas'],
    );
  });

  it('returns a refusal as it is', async () => {
    const refusal: AddGamesOutcome = {
      ok: false,
      refusal: { reason: 'games.tooManyUploads', limit: 10 },
    };
    server.add.mockResolvedValue(refusal);
    expect(await addGamesAction({})).toBe(refusal);
  });

  it('does nothing for a signed-out request', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(addGamesAction({ text: 'x', side: 'auto' })).rejects.toThrow(
      'redirect',
    );
    expect(server.add).not.toHaveBeenCalled();
  });
});
