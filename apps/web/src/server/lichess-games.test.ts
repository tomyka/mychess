// @vitest-environment node
import type { GameSyncResult } from '@mychess/db';
import type { LichessGame } from '@mychess/integrations';
import {
  LICHESS_IMPORTED_PERFS,
  type Account,
  type GameToStore,
} from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  importFromLichess,
  lichessSyncedAt,
  type LichessImportOutcome,
} from './lichess-games';

const NOW = new Date('2026-12-01T09:00:00Z');
const DB = { name: 'the db' };
const USERNAME = 'rokasp';
const BASE_URL = 'http://127.0.0.1:4010';

interface Added {
  added: number;
  duplicates: number;
  notStored: readonly number[];
}

interface FetchedGames {
  ok: true;
  value: { games: readonly LichessGame[]; dropped: number };
}

type Fetched =
  FetchedGames | { ok: false; refusal: { reason: 'lichess.unavailable' } };

interface GamesRequest {
  id: string;
  since: number;
  max: number;
  perfTypes: readonly string[];
  signal: AbortSignal;
  baseUrl?: string;
}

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
    ) => Promise<Added>
  >(),
  synced: vi.fn<(...args: unknown[]) => Promise<void>>(),
  trace: vi.fn<(...args: unknown[]) => Promise<GameSyncResult>>(),
  syncedAt: vi.fn<(...args: unknown[]) => Promise<Date | null>>(),
}));
const client = vi.hoisted(() => ({
  games: vi.fn<(request: GamesRequest) => Promise<Fetched>>(),
  // As the real client's: a RangeError of its own for an invalid user id.
  IdError: class LichessUserIdError extends RangeError {},
}));
const links = vi.hoisted(() => ({
  username: vi.fn<() => Promise<string | null>>(),
}));

vi.mock('@mychess/db', () => ({
  addImportedGamesWithCursor: db.add,
  countImportedGames: db.count,
  countRateLimited: db.rate,
  markGameSynced: db.synced,
  readGameSync: db.cursor,
  readGameSyncedAt: db.syncedAt,
  syncGameTraining: db.trace,
}));
vi.mock('@mychess/integrations', () => ({
  lichessUserGames: client.games,
  LichessUserIdError: client.IdError,
}));
vi.mock('./db', () => ({ getDb: () => DB }));
vi.mock('./env', () => ({
  readWebEnv: () => ({ LICHESS_API_URL: BASE_URL }),
}));
vi.mock('./provider-links', () => ({ lichessUsername: links.username }));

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

const pgn = (moves: string): string =>
  `[White "rokasp"]\n[Black "opponent"]\n[Result "1-0"]\n\n${moves} 1-0`;

const game = (
  id: string,
  createdAt: number,
  extra: Partial<LichessGame> = {},
): LichessGame => ({
  id,
  createdAt,
  pgn: pgn('1. e4 e5 2. Nf3 Nc6'),
  whiteId: USERNAME,
  blackId: 'opponent',
  variant: 'standard',
  perf: 'blitz',
  rated: true,
  ...extra,
});

const found = (games: readonly LichessGame[], dropped = 0): Fetched => ({
  ok: true,
  value: { games, dropped },
});

const ADDED: Added = { added: 0, duplicates: 0, notStored: [] };

const asked = (): GamesRequest | undefined => client.games.mock.calls[0]?.[0];

const storedCall = (): {
  games: readonly GameToStore[];
  cursor: { source: string; lastGameAt: Date };
  now: Date;
} => {
  const call = db.add.mock.calls[0];
  return {
    games: call?.[2] ?? [],
    cursor: call?.[3].cursor ?? { source: '', lastGameAt: new Date(0) },
    now: call?.[3].now ?? new Date(0),
  };
};

const summaryOf = (outcome: LichessImportOutcome) => {
  if (!outcome.ok) throw new Error('expected a summary');
  return outcome.summary;
};

beforeEach(() => {
  db.rate.mockReset().mockResolvedValue({ ok: true });
  db.cursor.mockReset().mockResolvedValue(null);
  db.count.mockReset().mockResolvedValue(3);
  db.trace.mockReset().mockResolvedValue({ traced: 0, changed: 0 });
  db.add.mockReset().mockResolvedValue({ ...ADDED, added: 1 });
  db.synced.mockReset().mockResolvedValue(undefined);
  db.syncedAt.mockReset();
  client.games.mockReset().mockResolvedValue(found([game('aaaaaaaa', 1000)]));
  links.username.mockReset().mockResolvedValue(USERNAME);
});

describe('importFromLichess', () => {
  it('refuses a press over the rate limit and fetches nothing (R-284)', async () => {
    db.rate.mockResolvedValue({
      ok: false,
      refusal: { reason: 'games.tooManyImports', limit: 1 },
    });
    expect(await importFromLichess(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'games.tooManyImports', limit: 1 },
    });
    expect(db.rate).toHaveBeenCalledWith(
      DB,
      'lichess-import:rokas',
      expect.objectContaining({ max: 1, windowMs: 60_000 }),
      NOW,
    );
    expect(client.games).not.toHaveBeenCalled();
    expect(db.add).not.toHaveBeenCalled();
    expect(db.synced).not.toHaveBeenCalled();
  });

  it('refuses an account with no Lichess link and fetches nothing (R-284)', async () => {
    links.username.mockResolvedValue(null);
    expect(await importFromLichess(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.notLinked' },
    });
    expect(client.games).not.toHaveBeenCalled();
    expect(db.add).not.toHaveBeenCalled();
  });

  it('treats a stored id Lichess would not issue as not linked', async () => {
    client.games.mockRejectedValue(new client.IdError('the id is invalid'));
    expect(await importFromLichess(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.notLinked' },
    });
    expect(db.add).not.toHaveBeenCalled();
  });

  it('lets an invalid base URL through as a configuration error, not as not linked', async () => {
    client.games.mockRejectedValue(new RangeError('the base URL is invalid'));
    await expect(importFromLichess(ACCOUNT, NOW)).rejects.toThrow(RangeError);
    expect(db.add).not.toHaveBeenCalled();
  });

  it('asks with the linked id in lower case, and matches the side by it', async () => {
    links.username.mockResolvedValue('RokasP');
    await importFromLichess(ACCOUNT, NOW);
    expect(asked()?.id).toBe('rokasp');
    expect(storedCall().games.map((g) => g.value.side)).toEqual(['white']);
  });

  it('lets any other error through', async () => {
    client.games.mockRejectedValue(new TypeError('a bug'));
    await expect(importFromLichess(ACCOUNT, NOW)).rejects.toThrow(TypeError);
  });

  it('asks for the last 200 games of the last 12 months the first time, with the linked id and the domain perfs', async () => {
    await importFromLichess(ACCOUNT, NOW);
    expect(client.games).toHaveBeenCalledTimes(1);
    expect(asked()).toMatchObject({
      id: USERNAME,
      since: Date.parse('2025-12-01T09:00:00Z'),
      max: 200,
    });
    expect(asked()?.perfTypes).toBe(LICHESS_IMPORTED_PERFS);
    expect(db.cursor).toHaveBeenCalledWith(DB, 'rokas', 'lichess');
  });

  it('asks for up to 1000 games after a recent cursor later', async () => {
    const cursor = Date.parse('2026-11-20T10:00:00Z');
    db.cursor.mockResolvedValue(new Date(cursor));
    await importFromLichess(ACCOUNT, NOW);
    expect(asked()).toMatchObject({ since: cursor + 1, max: 1000 });
  });

  it('never asks for games older than 12 months, whatever the cursor (R-296)', async () => {
    db.cursor.mockResolvedValue(new Date(5000));
    await importFromLichess(ACCOUNT, NOW);
    expect(asked()).toMatchObject({
      since: Date.parse('2025-12-01T09:00:00Z'),
      max: 1000,
    });
  });

  it('asks Lichess at the configured base URL with a 90 second limit', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await importFromLichess(ACCOUNT, NOW);
    expect(asked()?.baseUrl).toBe(BASE_URL);
    expect(timeout).toHaveBeenCalledWith(90_000);
    expect(asked()?.signal).toBeInstanceOf(AbortSignal);
    timeout.mockRestore();
  });

  it('passes a client refusal through and writes nothing', async () => {
    client.games.mockResolvedValue({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
    expect(await importFromLichess(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'lichess.unavailable' },
    });
    expect(db.add).not.toHaveBeenCalled();
    expect(db.synced).not.toHaveBeenCalled();
  });

  it('records the sync after storing the games (#484)', async () => {
    await importFromLichess(ACCOUNT, NOW);
    expect(db.synced).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      'lichess',
      NOW,
    );
    const stored = db.add.mock.invocationCallOrder[0] ?? Infinity;
    const synced = db.synced.mock.invocationCallOrder[0] ?? -Infinity;
    expect(stored).toBeLessThan(synced);
  });

  it('applies the stored games’ mistakes after storing them (R-315)', async () => {
    await importFromLichess(ACCOUNT, NOW);
    expect(db.trace).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    const stored = db.add.mock.invocationCallOrder[0] ?? Infinity;
    const traced = db.trace.mock.invocationCallOrder[0] ?? -Infinity;
    expect(stored).toBeLessThan(traced);
  });

  it('stores the games with the cursor at the newest game fetched', async () => {
    client.games.mockResolvedValue(
      found([game('aaaaaaaa', 3000), game('bbbbbbbb', 1000)]),
    );
    db.add.mockResolvedValue({ ...ADDED, added: 2 });
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    const stored = storedCall();
    expect(stored.games.map((g) => g.value.sourceGameId)).toEqual([
      'aaaaaaaa',
      'bbbbbbbb',
    ]);
    expect(stored.games.every((g) => g.value.side === 'white')).toBe(true);
    expect(stored.cursor).toEqual({
      source: 'lichess',
      lastGameAt: new Date(3000),
    });
    expect(stored.now).toBe(NOW);
    expect(summary).toEqual({
      added: 2,
      duplicates: 0,
      notStored: [],
      slotsLeft: 4997,
      fetched: 2,
      ignored: 0,
      atLimit: false,
      skippedMonths: 0,
    });
  });

  it('reports the ignored count of the decision and fetched as all the games', async () => {
    client.games.mockResolvedValue(
      found([
        game('aaaaaaaa', 4000, { perf: 'bullet' }),
        game('dddddddd', 1000),
      ]),
    );
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    expect(summary).toMatchObject({ fetched: 2, ignored: 1, notStored: [] });
  });

  it('lists a game the decision refused as not stored', async () => {
    client.games.mockResolvedValue(
      found([game('aaaaaaaa', 2000, { whiteId: 'x', blackId: 'y' })]),
    );
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    expect(summary.notStored).toEqual([
      expect.objectContaining({ game: 1, reason: 'game.sideUnknown' }),
    ]);
    expect(storedCall().games).toEqual([]);
  });

  it('still moves the cursor when every game fetched is already stored', async () => {
    db.add.mockResolvedValue({ ...ADDED, duplicates: 1 });
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    expect(db.add).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({ added: 0, duplicates: 1, fetched: 1 });
  });

  it('moves the cursor when every game fetched is ignored', async () => {
    client.games.mockResolvedValue(
      found([game('aaaaaaaa', 7000, { perf: 'bullet' })]),
    );
    await importFromLichess(ACCOUNT, NOW);
    expect(storedCall().games).toEqual([]);
    expect(storedCall().cursor.lastGameAt).toEqual(new Date(7000));
  });

  it('stores no game when none was fetched, and still records the sync (#484)', async () => {
    client.games.mockResolvedValue(found([]));
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    expect(db.add).not.toHaveBeenCalled();
    expect(db.synced).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      'lichess',
      NOW,
    );
    expect(summary).toEqual({
      added: 0,
      duplicates: 0,
      notStored: [],
      slotsLeft: 4997,
      fetched: 0,
      ignored: 0,
      atLimit: false,
      skippedMonths: 0,
    });
  });

  it('passes the decision on the limit to the summary, against the window asked', async () => {
    const games = Array.from({ length: 199 }, (_, i) =>
      game(`g${String(i).padStart(7, '0')}`, 1000 + i),
    );
    client.games.mockResolvedValue(found(games, 1));
    expect(summaryOf(await importFromLichess(ACCOUNT, NOW))).toMatchObject({
      fetched: 199,
      atLimit: true,
    });
    client.games.mockResolvedValue(found(games));
    expect(summaryOf(await importFromLichess(ACCOUNT, NOW))).toMatchObject({
      atLimit: false,
    });
  });

  // The boundary needs 999 games, whose import takes seconds, longer with
  // the gate's projects in parallel (R-211): it timed out at 5 s in CI.
  it(
    'measures the limit against the window of a later press, 1000, not 200',
    { timeout: 60_000 },
    async () => {
      db.cursor.mockResolvedValue(new Date(5000));
      const games = Array.from({ length: 999 }, (_, i) =>
        game(`g${String(i).padStart(7, '0')}`, 6000 + i),
      );
      client.games.mockResolvedValue(found(games, 1));
      expect(summaryOf(await importFromLichess(ACCOUNT, NOW))).toMatchObject({
        fetched: 999,
        atLimit: true,
      });
      client.games.mockResolvedValue(found(games.slice(0, 199), 1));
      expect(summaryOf(await importFromLichess(ACCOUNT, NOW))).toMatchObject({
        atLimit: false,
      });
    },
  );

  it('lists the games left out by the game limit as limit reached', async () => {
    client.games.mockResolvedValue(
      found([game('aaaaaaaa', 3000), game('bbbbbbbb', 2000)]),
    );
    db.add.mockResolvedValue({ ...ADDED, added: 1, notStored: [2] });
    db.count.mockResolvedValue(5000);
    const summary = summaryOf(await importFromLichess(ACCOUNT, NOW));
    expect(summary.notStored).toEqual([
      expect.objectContaining({ game: 2, reason: 'games.limitReached' }),
    ]);
    expect(summary.slotsLeft).toBe(0);
  });
});

describe('lichessSyncedAt (#484)', () => {
  it("reads the account's last Lichess sync", async () => {
    db.syncedAt.mockResolvedValue(NOW);
    expect(await lichessSyncedAt(ACCOUNT)).toEqual(NOW);
    expect(db.syncedAt).toHaveBeenCalledWith(DB, 'rokas', 'lichess');
  });
});
