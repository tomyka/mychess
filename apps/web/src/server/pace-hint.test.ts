// @vitest-environment node
import type { PaceHint, PaceChoice, WeekDay } from '@mychess/chess';
import type { PaceWeek } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentPaceHint } from './pace-hint';

const DB = { name: 'the db' };
const NOW = new Date('2026-12-10T10:00:00Z');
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

const server = vi.hoisted(() => ({
  summary:
    vi.fn<
      (account: unknown) => Promise<{ pace: PaceChoice; catchUpDays: number }>
    >(),
  week: vi.fn<(db: unknown, id: string, now: Date) => Promise<PaceWeek>>(),
}));

vi.mock('./training', () => ({ todaySummary: server.summary }));
vi.mock('@mychess/db', () => ({ paceWeek: server.week }));
vi.mock('./db', () => ({ getDb: () => DB }));

/** Seven days of 20 answers, 19 of them right: an easy week on Steady. */
const EASY: WeekDay[] = Array.from({ length: 7 }, () => ({
  answers: 20,
  passes: 19,
}));

const DAY_MS = 86_400_000;

beforeEach(() => {
  server.summary
    .mockReset()
    .mockResolvedValue({ pace: 'steady', catchUpDays: 0 });
  server.week.mockReset().mockResolvedValue({ days: EASY, hintAt: null });
});

describe('currentPaceHint (R-307)', () => {
  it('suggests the next pace up after an easy week, read from the player own week', async () => {
    const hint: PaceHint | null = await currentPaceHint(ACCOUNT, NOW);
    expect(hint).toEqual({ direction: 'up', to: 'intensive', reason: 'easy' });
    expect(server.week).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
  });

  it('judges the week against the budget of the current pace', async () => {
    // 20 a day fills Steady's budget but not Intensive's 40.
    server.summary.mockResolvedValue({ pace: 'intensive', catchUpDays: 0 });
    expect(await currentPaceHint(ACCOUNT, NOW)).toBeNull();
  });

  it('suggests a pace down for a backlog of 14 days', async () => {
    server.summary.mockResolvedValue({ pace: 'steady', catchUpDays: 14 });
    server.week.mockResolvedValue({
      days: EASY.map(() => ({ answers: 5, passes: 5 })),
      hintAt: null,
    });
    expect(await currentPaceHint(ACCOUNT, NOW)).toEqual({
      direction: 'down',
      to: 'gentle',
      reason: 'backlog',
    });
  });

  it('suggests nothing on a custom pace, reading no week', async () => {
    server.summary.mockResolvedValue({ pace: 'custom', catchUpDays: 0 });
    expect(await currentPaceHint(ACCOUNT, NOW)).toBeNull();
    expect(server.week).not.toHaveBeenCalled();
  });

  it('waits a week after the player dealt with a suggestion', async () => {
    server.week.mockResolvedValue({
      days: EASY,
      hintAt: new Date(NOW.getTime() - 6 * DAY_MS),
    });
    expect(await currentPaceHint(ACCOUNT, NOW)).toBeNull();
    server.week.mockResolvedValue({
      days: EASY,
      hintAt: new Date(NOW.getTime() - 7 * DAY_MS),
    });
    expect(await currentPaceHint(ACCOUNT, NOW)).not.toBeNull();
  });
});
