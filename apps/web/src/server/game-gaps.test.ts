// @vitest-environment node
import { emptyGraph } from '@mychess/chess';
import { describe, expect, it, vi } from 'vitest';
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
}));

// Which games the read counts, and for whom, is the db feature suite's.
vi.mock('@mychess/db', () => ({ ownGameGaps: db.gaps }));
vi.mock('./db', () => ({ getDb: () => DB }));

describe('repertoireGaps (R-323)', () => {
  it('reads the gaps of the given account now and gives what the page shows', async () => {
    const graph = emptyGraph('white');
    db.gaps.mockResolvedValue([
      {
        fromKey: 'k',
        san: 'c5',
        games: 3,
        lastPlayedAt: new Date('2026-12-01T10:00:00Z'),
        lastGameId: 'g-1',
      },
    ]);
    const before = Date.now();
    expect(await repertoireGaps('rokas', graph)).toEqual([
      { fromKey: 'k', san: 'c5', games: 3, lastGameId: 'g-1' },
    ]);
    const [given, player, read, now] = db.gaps.mock.calls[0] ?? [];
    expect([given, player, read]).toEqual([DB, 'rokas', graph]);
    expect(now?.getTime()).toBeGreaterThanOrEqual(before);
  });
});
