// @vitest-environment node
import { emptyGraph } from '@mychess/chess';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { repertoireGaps } from './game-gaps';

const DB = { name: 'the db' };

const db = vi.hoisted(() => ({
  gaps: vi.fn<
    (
      db: unknown,
      playerId: string,
      graph: unknown,
      now: Date,
    ) => Promise<unknown[]>
  >(),
  stamp:
    vi.fn<
      (
        db: unknown,
        playerId: string,
        side: string,
        now: Date,
      ) => Promise<string>
    >(),
}));

// Which games the reads count, and for whom, is the db feature suite's.
vi.mock('@mychess/db', () => ({
  ownGameGaps: db.gaps,
  gapGamesStamp: db.stamp,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

const GAP = {
  fromKey: 'k',
  san: 'c5',
  games: 3,
  lastPlayedAt: new Date('2026-12-01T10:00:00Z'),
  lastGameId: 'g-1',
};

const SHOWN = [{ fromKey: 'k', san: 'c5', games: 3, lastGameId: 'g-1' }];

/** The read of a repertoire of its own id, so no test meets another's entry. */
const read = (repertoireId: string, version = 1) => ({
  accountId: 'rokas',
  repertoireId,
  version,
  graph: emptyGraph('white'),
});

describe('repertoireGaps (R-323, #521)', () => {
  beforeEach(() => {
    db.gaps.mockReset().mockResolvedValue([GAP]);
    db.stamp.mockReset().mockResolvedValue('stamp-1');
  });

  it('reads the gaps of the given account now and gives what the page shows', async () => {
    const given = read('r-read');
    const before = Date.now();
    expect(await repertoireGaps(given)).toEqual(SHOWN);
    const [onDb, player, graph, now] = db.gaps.mock.calls[0] ?? [];
    expect([onDb, player, graph]).toEqual([DB, 'rokas', given.graph]);
    expect(now?.getTime()).toBeGreaterThanOrEqual(before);
    const [stampDb, stampPlayer, side, stampNow] = db.stamp.mock.calls[0] ?? [];
    expect([stampDb, stampPlayer, side, stampNow]).toEqual([
      DB,
      'rokas',
      'white',
      now,
    ]);
  });

  it('gives the kept gaps while the version and the games stamp stay', async () => {
    expect(await repertoireGaps(read('r-kept'))).toEqual(SHOWN);
    db.gaps.mockResolvedValue([]);
    expect(await repertoireGaps(read('r-kept'))).toEqual(SHOWN);
    expect(db.gaps).toHaveBeenCalledOnce();
    expect(db.stamp).toHaveBeenCalledTimes(2);
  });

  it('checks the games again on a new games stamp', async () => {
    await repertoireGaps(read('r-stamp'));
    db.gaps.mockResolvedValue([]);
    db.stamp.mockResolvedValue('stamp-2');
    expect(await repertoireGaps(read('r-stamp'))).toEqual([]);
    expect(db.gaps).toHaveBeenCalledTimes(2);
  });

  it('checks the games again on a new version', async () => {
    await repertoireGaps(read('r-version', 1));
    db.gaps.mockResolvedValue([]);
    expect(await repertoireGaps(read('r-version', 2))).toEqual([]);
    expect(db.gaps).toHaveBeenCalledTimes(2);
  });

  it('never gives one account the gaps kept for another', async () => {
    await repertoireGaps(read('r-account'));
    db.gaps.mockResolvedValue([]);
    expect(
      await repertoireGaps({ ...read('r-account'), accountId: 'egle' }),
    ).toEqual([]);
    expect(db.gaps.mock.calls[1]?.[1]).toBe('egle');
    expect(db.stamp.mock.calls[1]?.[1]).toBe('egle');
  });
});
