// @vitest-environment node
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsOverview } from './settings-overview';

const DB = { name: 'the db' };
const NOW = new Date('2026-12-11T10:00:00Z');
const ACCOUNT: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas Petrauskas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

const STEADY = {
  reviewBudget: 20,
  breakEvery: 10,
  learningHold: 40,
  variationsPerDay: 1,
  learnArrows: true,
};

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<Account>>(),
  links: vi.fn<() => Promise<unknown[]>>(),
  coaches: vi.fn<(db: unknown, id: string) => Promise<unknown[]>>(),
  training: vi.fn<(db: unknown, id: string) => Promise<unknown>>(),
  unlinked: vi.fn<(id: string, links: unknown) => Promise<boolean>>(),
  chesscom: vi.fn<(db: unknown, id: string) => Promise<unknown>>(),
}));

vi.mock('./session', () => ({ requireOnboarded: server.account }));
vi.mock('./provider-links', () => ({ linkedProviders: server.links }));
vi.mock('./lichess-unlinked', () => ({ showLichessUnlinked: server.unlinked }));
vi.mock('./db', () => ({ getDb: () => DB }));
vi.mock('@mychess/db', () => ({
  playerCoaches: server.coaches,
  readChesscomLink: server.chesscom,
  trainingSettings: server.training,
}));

beforeEach(() => {
  server.account.mockReset().mockResolvedValue(ACCOUNT);
  server.links.mockReset().mockResolvedValue([]);
  server.coaches.mockReset().mockResolvedValue([]);
  server.training
    .mockReset()
    .mockResolvedValue({ settings: STEADY, repertoires: [] });
  server.unlinked.mockReset().mockResolvedValue(false);
  server.chesscom.mockReset().mockResolvedValue(null);
});

describe('settingsOverview (#485)', () => {
  it('reads each row of the list for the session account', async () => {
    const links = [{ id: 'l1', provider: 'lichess' }];
    server.links.mockResolvedValue(links);
    server.coaches.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }]);
    server.unlinked.mockResolvedValue(true);
    server.chesscom.mockResolvedValue({
      accountId: 'rokas_p',
      username: 'Rokas_P',
      linkedAt: NOW,
    });
    expect(await settingsOverview()).toEqual({
      displayName: 'Rokas Petrauskas',
      pace: 'steady',
      reviewBudget: 20,
      providers: ['lichess'],
      chesscom: 'Rokas_P',
      coaches: 2,
      isCoach: false,
      lichessUnlinked: true,
    });
    expect(server.chesscom).toHaveBeenCalledWith(DB, 'rokas');
    expect(server.coaches).toHaveBeenCalledWith(DB, 'rokas');
    expect(server.training).toHaveBeenCalledWith(DB, 'rokas');
    expect(server.unlinked).toHaveBeenCalledWith('rokas', links);
  });

  it('says Custom off the paces, and Coach mode on for a coach', async () => {
    server.account.mockResolvedValue({ ...ACCOUNT, coachSince: NOW });
    server.training.mockResolvedValue({
      settings: { ...STEADY, reviewBudget: 25 },
      repertoires: [],
    });
    expect(await settingsOverview()).toMatchObject({
      pace: 'custom',
      reviewBudget: 25,
      isCoach: true,
    });
  });
});
