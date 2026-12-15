// @vitest-environment node
import type { Account, GameToStore } from '@mychess/domain';
import type { ChesscomGame } from '@mychess/integrations';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chesscomLinked,
  chesscomSyncedAt,
  importFromChesscom,
  type ChesscomImportOutcome,
} from './chesscom-games';

const NOW = new Date('2026-12-14T09:00:00Z');
const DB = { name: 'the db' };
const BASE_URL = 'http://127.0.0.1:3191';

interface GamesRequest {
  username: string;
  since: number;
  max: number;
  wanted: (game: ChesscomGame) => boolean;
  signal: AbortSignal;
  baseUrl?: string;
}

type Fetched =
  | {
      ok: true;
      value: {
        games: readonly ChesscomGame[];
        dropped: number;
        skippedMonths: number;
      };
    }
  | { ok: false; refusal: { reason: 'chesscom.unavailable' } };

const db = vi.hoisted(() => ({
  rate: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  cursor: vi.fn<(...args: unknown[]) => Promise<Date | null>>(),
  count: vi.fn<(...args: unknown[]) => Promise<number>>(),
  add: vi.fn<
    (
      db: unknown,
      playerId: string,
      games: readonly GameToStore[],
      options: { now: Date; cursor: { source: string; lastGameAt: Date } },
    ) => Promise<{ added: number; duplicates: number; notStored: number[] }>
  >(),
  synced: vi.fn<(...args: unknown[]) => Promise<void>>(),
  syncedAt: vi.fn<(...args: unknown[]) => Promise<Date | null>>(),
  link: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
const client = vi.hoisted(() => ({
  games: vi.fn<(request: GamesRequest) => Promise<Fetched>>(),
  UsernameError: class ChesscomUsernameError extends RangeError {},
}));

vi.mock('@mychess/db', () => ({
  addImportedGamesWithCursor: db.add,
  countImportedGames: db.count,
  countRateLimited: db.rate,
  markGameSynced: db.synced,
  readChesscomLink: db.link,
  readGameSync: db.cursor,
  readGameSyncedAt: db.syncedAt,
  syncGameTraining: () => Promise.resolve({ traced: 0, changed: 0 }),
}));
vi.mock('@mychess/integrations', () => ({
  chesscomGames: client.games,
  ChesscomUsernameError: client.UsernameError,
}));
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

const game = (n: number, extra: Partial<ChesscomGame> = {}): ChesscomGame => ({
  url: `https://www.chess.com/game/live/${String(n)}`,
  pgn: `[White "Rokas_P"]\n[Black "Opp${String(n)}"]\n[Result "1-0"]\n[TimeControl "300"]\n\n1. e4 e5 2. Nf3 Nc6 1-0`,
  endTime: n * 1000,
  rated: true,
  rules: 'chess',
  timeClass: 'blitz',
  timeControl: '300',
  initialSetup: null,
  white: 'Rokas_P',
  black: `Opp${String(n)}`,
  ...extra,
});

const found = (
  games: readonly ChesscomGame[],
  dropped = 0,
  skippedMonths = 0,
): Fetched => ({
  ok: true,
  value: { games, dropped, skippedMonths },
});

const asked = (): GamesRequest | undefined => client.games.mock.calls[0]?.[0];

const summaryOf = (outcome: ChesscomImportOutcome) => {
  if (!outcome.ok) throw new Error('expected a summary');
  return outcome.summary;
};

beforeEach(() => {
  db.rate.mockReset().mockResolvedValue({ ok: true });
  db.cursor.mockReset().mockResolvedValue(null);
  db.count.mockReset().mockResolvedValue(3);
  db.add
    .mockReset()
    .mockResolvedValue({ added: 1, duplicates: 0, notStored: [] });
  db.synced.mockReset().mockResolvedValue(undefined);
  db.syncedAt.mockReset();
  db.link.mockReset().mockResolvedValue({
    accountId: 'rokas_p',
    username: 'Rokas_P',
    linkedAt: NOW,
  });
  client.games.mockReset().mockResolvedValue(found([game(3)]));
});

describe('importFromChesscom (R-314)', () => {
  it('refuses a press over the rate limit on its own counter and fetches nothing', async () => {
    db.rate.mockResolvedValue({
      ok: false,
      refusal: { reason: 'games.tooManyImports', limit: 1 },
    });
    expect(await importFromChesscom(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'games.tooManyImports', limit: 1 },
    });
    expect(db.rate).toHaveBeenCalledWith(
      DB,
      'chesscom-import:rokas',
      expect.objectContaining({ max: 1, windowMs: 60_000 }),
      NOW,
    );
    expect(client.games).not.toHaveBeenCalled();
  });

  it('refuses an account with no Chess.com link and fetches nothing', async () => {
    db.link.mockResolvedValue(null);
    expect(await importFromChesscom(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.notLinked' },
    });
    expect(client.games).not.toHaveBeenCalled();
  });

  it('treats a stored username the client will not ask for as not linked', async () => {
    client.games.mockRejectedValue(new client.UsernameError('bad'));
    expect(await importFromChesscom(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.notLinked' },
    });
  });

  it('lets any other error through', async () => {
    client.games.mockRejectedValue(new RangeError('the base URL is invalid'));
    await expect(importFromChesscom(ACCOUNT, NOW)).rejects.toThrow(RangeError);
  });

  it('asks for the last 200 wanted games of the last 12 months the first time, at the configured origin', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await importFromChesscom(ACCOUNT, NOW);
    expect(asked()).toMatchObject({
      username: 'rokas_p',
      since: Date.parse('2025-12-14T09:00:00Z'),
      max: 200,
      baseUrl: BASE_URL,
    });
    expect(timeout).toHaveBeenCalledWith(90_000);
    expect(db.cursor).toHaveBeenCalledWith(DB, 'rokas', 'chesscom');
    timeout.mockRestore();
  });

  it("gives the client the domain's rule of a wanted game", async () => {
    await importFromChesscom(ACCOUNT, NOW);
    const wanted = asked()?.wanted;
    expect(wanted?.(game(1))).toBe(true);
    expect(wanted?.(game(1, { timeControl: '60' }))).toBe(false);
    expect(wanted?.(game(1, { timeControl: '1/86400' }))).toBe(false);
  });

  it('asks for up to 1000 games after the cursor later', async () => {
    const cursor = Date.parse('2026-12-01T10:00:00Z');
    db.cursor.mockResolvedValue(new Date(cursor));
    await importFromChesscom(ACCOUNT, NOW);
    expect(asked()).toMatchObject({ since: cursor + 1, max: 1000 });
  });

  it('passes a client refusal through and writes nothing', async () => {
    client.games.mockResolvedValue({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
    expect(await importFromChesscom(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'chesscom.unavailable' },
    });
    expect(db.add).not.toHaveBeenCalled();
    expect(db.synced).not.toHaveBeenCalled();
  });

  it('stores the wanted games with the cursor at the newest end time, and reports the taken ones', async () => {
    client.games.mockResolvedValue(
      found([game(9, { timeControl: '60' }), game(5), game(4)]),
    );
    db.add.mockResolvedValue({ added: 2, duplicates: 0, notStored: [] });
    const summary = summaryOf(await importFromChesscom(ACCOUNT, NOW));
    const call = db.add.mock.calls[0];
    expect(call?.[2].map((g) => g.value.sourceGameId)).toEqual([
      'https://www.chess.com/game/live/5',
      'https://www.chess.com/game/live/4',
    ]);
    expect(call?.[2].every((g) => g.value.source === 'chesscom')).toBe(true);
    expect(call?.[3].cursor).toEqual({
      source: 'chesscom',
      lastGameAt: new Date(9000),
    });
    expect(summary).toEqual({
      added: 2,
      duplicates: 0,
      notStored: [],
      slotsLeft: 4997,
      fetched: 2,
      ignored: 1,
      atLimit: false,
      skippedMonths: 0,
    });
    expect(db.synced).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      'chesscom',
      NOW,
    );
  });

  it('imports the other months and counts a month passed over as too large (#502)', async () => {
    client.games.mockResolvedValue(found([game(5)], 0, 1));
    db.add.mockResolvedValue({ added: 1, duplicates: 0, notStored: [] });
    const summary = summaryOf(await importFromChesscom(ACCOUNT, NOW));
    expect(summary).toMatchObject({ added: 1, fetched: 1, skippedMonths: 1 });
    expect(db.synced).toHaveBeenCalledOnce();
  });

  it('stores nothing when nothing was fetched, and still records the sync', async () => {
    client.games.mockResolvedValue(found([]));
    const summary = summaryOf(await importFromChesscom(ACCOUNT, NOW));
    expect(db.add).not.toHaveBeenCalled();
    expect(db.synced).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ added: 0, fetched: 0, atLimit: false });
  });
});

describe('chesscomSyncedAt', () => {
  it("reads the account's last Chess.com sync", async () => {
    db.syncedAt.mockResolvedValue(NOW);
    expect(await chesscomSyncedAt(ACCOUNT)).toEqual(NOW);
    expect(db.syncedAt).toHaveBeenCalledWith(DB, 'rokas', 'chesscom');
  });
});

describe('chesscomLinked', () => {
  it("says whether the account's Chess.com link exists", async () => {
    db.link.mockResolvedValue(null);
    expect(await chesscomLinked(ACCOUNT)).toBe(false);
    db.link.mockResolvedValue({
      accountId: 'rokas_p',
      username: 'Rokas_P',
      linkedAt: NOW,
    });
    expect(await chesscomLinked(ACCOUNT)).toBe(true);
    expect(db.link).toHaveBeenCalledWith(DB, 'rokas');
  });
});
