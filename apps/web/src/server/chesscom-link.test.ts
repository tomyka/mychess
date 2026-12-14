// @vitest-environment node
import type { Account, PendingChesscomCode } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkChesscomCode,
  chesscomLinkView,
  requestChesscomCode,
  unlinkChesscomAccount,
} from './chesscom-link';

const NOW = new Date('2026-12-14T10:00:00Z');
const DB = { name: 'the db' };
const BASE_URL = 'http://127.0.0.1:3191';

const PENDING: PendingChesscomCode = {
  username: 'Rokas_P',
  code: 'mychess-ab3cd5ef',
  expiresAt: new Date('2026-12-14T10:20:00Z'),
};

interface ProfileRequest {
  username: string;
  signal: AbortSignal;
  baseUrl?: string;
}

const db = vi.hoisted(() => ({
  rate: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  code: vi.fn<(...args: unknown[]) => Promise<PendingChesscomCode | null>>(),
  link: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  save: vi.fn<(...args: unknown[]) => Promise<void>>(),
  store: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  unlink: vi.fn<(...args: unknown[]) => Promise<void>>(),
}));
const client = vi.hoisted(() => ({
  profile: vi.fn<(request: ProfileRequest) => Promise<unknown>>(),
}));

vi.mock('@mychess/db', () => ({
  countRateLimited: db.rate,
  linkChesscom: db.store,
  readChesscomCode: db.code,
  readChesscomLink: db.link,
  saveChesscomCode: db.save,
  unlinkChesscom: db.unlink,
}));
vi.mock('@mychess/integrations', () => ({ chesscomProfile: client.profile }));
vi.mock('./db', () => ({ getDb: () => DB }));
vi.mock('./env', () => ({
  readWebEnv: () => ({ CHESSCOM_API_URL: BASE_URL }),
}));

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

const profile = (location: string | null) => ({
  ok: true,
  value: { username: 'Rokas_P', location, playerId: 1 },
});

beforeEach(() => {
  db.rate.mockReset().mockResolvedValue({ ok: true });
  db.code.mockReset().mockResolvedValue(PENDING);
  db.link.mockReset().mockResolvedValue(null);
  db.save.mockReset().mockResolvedValue(undefined);
  db.store.mockReset().mockResolvedValue({ ok: true });
  db.unlink.mockReset().mockResolvedValue(undefined);
  client.profile.mockReset().mockResolvedValue(profile('mychess-ab3cd5ef'));
});

describe('chesscomLinkView', () => {
  it('shows the linked username, and no code', async () => {
    db.link.mockResolvedValue({
      accountId: 'rokas_p',
      username: 'Rokas_P',
      linkedAt: NOW,
    });
    expect(await chesscomLinkView(ACCOUNT, NOW)).toEqual({
      linked: { username: 'Rokas_P' },
      pending: null,
    });
  });

  it('shows the live pending code', async () => {
    expect(await chesscomLinkView(ACCOUNT, NOW)).toEqual({
      linked: null,
      pending: {
        username: 'Rokas_P',
        code: 'mychess-ab3cd5ef',
        expiresAt: '2026-12-14T10:20:00.000Z',
      },
    });
  });

  it('shows neither for an expired code', async () => {
    const later = new Date('2026-12-14T10:20:00Z');
    expect(await chesscomLinkView(ACCOUNT, later)).toEqual({
      linked: null,
      pending: null,
    });
  });
});

describe('requestChesscomCode (R-314)', () => {
  it('saves a new 30-minute code for the trimmed username', async () => {
    expect(await requestChesscomCode(ACCOUNT, '  Rokas_P ', NOW)).toEqual({
      ok: true,
    });
    const [, accountId, saved, now] = db.save.mock.calls[0] ?? [];
    expect(accountId).toBe('rokas');
    expect(now).toBe(NOW);
    expect(saved).toMatchObject({
      username: 'Rokas_P',
      expiresAt: new Date('2026-12-14T10:30:00Z'),
    });
    expect(JSON.stringify(saved)).toMatch(/"code":"mychess-[a-z2-9]{8}"/);
    expect(client.profile).not.toHaveBeenCalled();
  });

  it('refuses a username the app will not ask for, saving nothing', async () => {
    expect(await requestChesscomCode(ACCOUNT, 'a b', NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.usernameInvalid' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('refuses while a Chess.com account is linked', async () => {
    db.link.mockResolvedValue({ accountId: 'x', username: 'x', linkedAt: NOW });
    expect(await requestChesscomCode(ACCOUNT, 'Other', NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.alreadyLinked' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });
});

describe('checkChesscomCode (R-314)', () => {
  it('reads the profile once at the configured origin and links the account', async () => {
    expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({ ok: true });
    expect(db.rate).toHaveBeenCalledWith(
      DB,
      'chesscom-check:rokas',
      expect.objectContaining({ max: 10, windowMs: 60_000 }),
      NOW,
    );
    expect(client.profile).toHaveBeenCalledTimes(1);
    expect(client.profile.mock.calls[0]?.[0]).toMatchObject({
      username: 'Rokas_P',
      baseUrl: BASE_URL,
    });
    expect(db.store).toHaveBeenCalledWith(
      DB,
      'rokas',
      { accountId: 'rokas_p', username: 'Rokas_P' },
      NOW,
    );
  });

  it('refuses over the check limit before reading anything', async () => {
    db.rate.mockResolvedValue({
      ok: false,
      refusal: { reason: 'chesscom.tooManyChecks', limit: 10 },
    });
    expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.tooManyChecks', limit: 10 },
    });
    expect(db.code).not.toHaveBeenCalled();
    expect(client.profile).not.toHaveBeenCalled();
  });

  it('refuses without a live code, asking Chess.com nothing', async () => {
    db.code.mockResolvedValue(null);
    expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.noCode' },
    });
    expect(client.profile).not.toHaveBeenCalled();
  });

  it('refuses when the Location does not hold the code, linking nothing', async () => {
    client.profile.mockResolvedValue(profile('Vilnius'));
    expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.codeNotFound' },
    });
    expect(db.store).not.toHaveBeenCalled();
  });

  it.each(['chesscom.unavailable', 'chesscom.userNotFound'])(
    'passes the client refusal %s through',
    async (reason) => {
      client.profile.mockResolvedValue({ ok: false, refusal: { reason } });
      expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({
        ok: false,
        refusal: { reason },
      });
      expect(db.store).not.toHaveBeenCalled();
    },
  );

  it('passes on that another player linked the account', async () => {
    db.store.mockResolvedValue({
      ok: false,
      refusal: { reason: 'chesscom.linkedElsewhere' },
    });
    expect(await checkChesscomCode(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.linkedElsewhere' },
    });
  });
});

describe('unlinkChesscomAccount', () => {
  it("removes the account's own link", async () => {
    await unlinkChesscomAccount(ACCOUNT);
    expect(db.unlink).toHaveBeenCalledExactlyOnceWith(DB, 'rokas');
  });
});
