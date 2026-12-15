import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LichessImportOutcome } from '../../server/lichess-games';
import { importFromLichessAction } from './import-lichess-actions';

const NOW = new Date('2026-12-01T10:00:00Z');

const ACCOUNT = { id: 'rokas', displayName: 'Rokas' };

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  run: vi.fn<(account: unknown, now: Date) => Promise<LichessImportOutcome>>(),
}));

vi.mock('../../server/session', () => ({
  requireOnboarded: server.account,
}));
vi.mock('../../server/lichess-games', () => ({
  importFromLichess: server.run,
}));

const OUTCOME: LichessImportOutcome = {
  ok: true,
  summary: {
    added: 2,
    duplicates: 1,
    notStored: [],
    slotsLeft: 4997,
    fetched: 3,
    ignored: 0,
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

describe('importFromLichessAction', () => {
  it('imports for the session account and returns the outcome', async () => {
    expect(await importFromLichessAction()).toBe(OUTCOME);
    expect(server.run).toHaveBeenCalledWith(ACCOUNT, NOW);
  });

  it('returns a refusal as the use case gave it', async () => {
    const refusal: LichessImportOutcome = {
      ok: false,
      refusal: { reason: 'games.tooManyImports', limit: 1 },
    };
    server.run.mockResolvedValue(refusal);
    expect(await importFromLichessAction()).toBe(refusal);
  });

  it('lets the signed-out redirect surface and imports nothing', async () => {
    const redirect = new Error('NEXT_REDIRECT');
    server.account.mockRejectedValue(redirect);
    await expect(importFromLichessAction()).rejects.toBe(redirect);
    expect(server.run).not.toHaveBeenCalled();
  });
});
