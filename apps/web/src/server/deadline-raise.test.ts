// @vitest-environment node
import { allowanceOf, importPgn, type RepertoireGraph } from '@mychess/chess';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentLateDeadline } from './deadline-raise';

const server = vi.hoisted(() => ({
  day: vi.fn<(account: unknown) => Promise<unknown>>(),
}));

vi.mock('./training', () => ({ trainingDay: server.day }));

const NOW = new Date('2026-11-30T09:00:00Z');
/** Rokas, signed in and onboarded: the session account. */
const ACCOUNT: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Two variations, nothing started, one a day.
const TWO = graph('1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nf3 *');

const read = (repertoire: Record<string, unknown>) => ({
  repertoires: [{ id: 'x', graph: TWO, ...repertoire }],
  day: {
    repertoires: [{ id: 'x', graph: TWO, paused: false }],
    tracked: new Set(),
    allowance: allowanceOf({ variationsPerDay: 1 }),
    openVariations: new Map(),
  },
  now: NOW,
});

beforeEach(() => {
  server.day.mockReset();
});

describe('currentLateDeadline (R-317)', () => {
  it("is the session account's assignment's late estimate on today's day", async () => {
    server.day.mockResolvedValue(
      read({ kind: 'assigned', deadline: '2026-11-30' }),
    );
    expect(await currentLateDeadline(ACCOUNT, 'x')).toEqual({
      kind: 'late',
      daysLate: 1,
      raise: { perDay: 2, daysLate: 0 },
    });
    expect(server.day).toHaveBeenCalledWith(ACCOUNT);
  });

  it('is null in time, without a deadline, for an own repertoire or one not theirs', async () => {
    server.day.mockResolvedValue(
      read({ kind: 'assigned', deadline: '2026-12-01' }),
    );
    expect(await currentLateDeadline(ACCOUNT, 'x')).toBeNull();
    expect(await currentLateDeadline(ACCOUNT, 'y')).toBeNull();
    server.day.mockResolvedValue(read({ kind: 'assigned', deadline: null }));
    expect(await currentLateDeadline(ACCOUNT, 'x')).toBeNull();
    server.day.mockResolvedValue(read({ kind: 'own' }));
    expect(await currentLateDeadline(ACCOUNT, 'x')).toBeNull();
  });
});
