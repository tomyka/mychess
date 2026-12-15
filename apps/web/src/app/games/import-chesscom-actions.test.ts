import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChesscomImportOutcome } from '../../server/chesscom-games';
import { importFromChesscomAction } from './import-chesscom-actions';

const NOW = new Date('2026-12-01T10:00:00Z');

const ACCOUNT = { id: 'rokas', displayName: 'Rokas' };

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  run: vi.fn<(account: unknown, now: Date) => Promise<ChesscomImportOutcome>>(),
}));

vi.mock('../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../server/chesscom-games', () => ({
  importFromChesscom: server.run,
}));

const OUTCOME: ChesscomImportOutcome = {
  ok: true,
  summary: {
    added: 2,
    duplicates: 1,
    notStored: [],
    slotsLeft: 4997,
    fetched: 3,
    ignored: 4,
    atLimit: false,
    skippedMonths: 0,
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.run.mockReset().mockResolvedValue(OUTCOME);
  return () => {
    vi.useRealTimers();
  };
});

describe('importFromChesscomAction (#436)', () => {
  it('imports for the session account and returns the outcome', async () => {
    expect(await importFromChesscomAction()).toBe(OUTCOME);
    expect(server.run).toHaveBeenCalledWith(ACCOUNT, NOW);
  });

  it('returns a refusal as the use case gave it', async () => {
    const refusal: ChesscomImportOutcome = {
      ok: false,
      refusal: { reason: 'chesscom.notLinked' },
    };
    server.run.mockResolvedValue(refusal);
    expect(await importFromChesscomAction()).toBe(refusal);
  });

  it('lets the signed-out redirect surface and imports nothing', async () => {
    const redirect = new Error('NEXT_REDIRECT');
    server.account.mockRejectedValue(redirect);
    await expect(importFromChesscomAction()).rejects.toBe(redirect);
    expect(server.run).not.toHaveBeenCalled();
  });
});
