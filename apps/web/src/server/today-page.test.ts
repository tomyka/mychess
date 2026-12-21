// @vitest-environment node
import { START_KEY } from '@mychess/chess';
import type { GameSyncResult, LinkedAccount } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readLinkedQuery } from '../lib/routes';
import type { TodayForkOffer } from './assignment-pages';
import type { PaceHint } from '@mychess/chess';
import type { RepertoireCardData } from './repertoire-cards';
import { todayPage } from './today-page';
import type { TodaySummary } from './training';

const DB = { db: 'today' };

const server = vi.hoisted(() => ({
  offers: vi.fn<(account: Account) => Promise<TodayForkOffer[]>>(),
  cards: vi.fn<(account: Account) => Promise<RepertoireCardData[]>>(),
  summary: vi.fn<(account: Account) => Promise<TodaySummary>>(),
  hint: vi.fn<(account: Account) => Promise<PaceHint | null>>(),
  coaches: vi.fn<(db: unknown, playerId: string) => Promise<LinkedAccount[]>>(),
  sync: vi.fn<
    (db: unknown, playerId: string, now: Date) => Promise<GameSyncResult>
  >(),
}));

// The loaders the page joins read the session and the db.
vi.mock('./assignment-pages', () => ({ todayForkOffers: server.offers }));
vi.mock('./repertoire-cards', () => ({ repertoireCards: server.cards }));
vi.mock('./training', () => ({ todaySummary: server.summary }));
vi.mock('./pace-hint', () => ({ currentPaceHint: server.hint }));
vi.mock('@mychess/db', () => ({
  playerCoaches: server.coaches,
  syncGameTraining: server.sync,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

/** Repertoire `id`'s card; trained unless `teaching`. */
const card = (id: string, teaching = false): RepertoireCardData => ({
  id,
  name: `Name ${id}`,
  side: 'black',
  splitKey: START_KEY,
  opening: null,
  variations: 1,
  moves: 1,
  facts: {
    kind: 'own',
    updatedAt: new Date('2026-11-01T08:00:00Z'),
    forkCoachName: null,
    assignedTo: teaching ? 3 : 0,
  },
  training: teaching
    ? null
    : {
        standing: {
          counts: { notStarted: 1, skipped: 0, due: 0, learned: 0 },
          mastered: false,
        },
        masteredShare: null,
        due: 0,
        action: { kind: 'learn', variationId: 'c1' },
      },
});

describe('todayPage', () => {
  const NOW = new Date('2026-11-25T08:00:00Z');
  const ROKAS: Account = {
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
  const SUMMARY: TodaySummary = {
    due: 0,
    fromGames: 0,
    minutes: 0,
    waiting: 0,
    catchUpDays: 0,
    learningHeld: false,
    pace: 'steady',
    nextDue: null,
    learn: { repertoireId: 'r-1', variationId: 'c1' },
    forecast: [0, 0, 0, 0, 0, 0, 0],
  };
  const OFFER = { id: 'f1', name: 'Kita', coachName: 'Rimantas', daysLeft: 3 };

  beforeEach(() => {
    server.coaches.mockReset();
    server.summary.mockReset().mockResolvedValue(SUMMARY);
    server.hint.mockReset().mockResolvedValue(null);
    server.cards.mockReset().mockResolvedValue([]);
    server.offers.mockReset().mockResolvedValue([]);
    server.sync.mockReset().mockResolvedValue({ traced: 0, changed: 0 });
  });

  it('brings the account’s games into training before it reads (R-315, R-318)', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    try {
      await todayPage(ROKAS, readLinkedQuery({}));
    } finally {
      vi.useRealTimers();
    }
    expect(server.sync).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    const synced = server.sync.mock.invocationCallOrder[0] ?? Infinity;
    const read = server.summary.mock.invocationCallOrder[0] ?? -Infinity;
    const cards = server.cards.mock.invocationCallOrder[0] ?? -Infinity;
    expect(synced).toBeLessThan(read);
    expect(synced).toBeLessThan(cards);
  });

  it('carries the pace suggestion read for the session account (R-307)', async () => {
    const hint: PaceHint = { direction: 'up', to: 'intensive', reason: 'easy' };
    server.hint.mockResolvedValue(hint);
    expect((await todayPage(ROKAS, readLinkedQuery({}))).paceHint).toEqual(
      hint,
    );
    expect(server.hint).toHaveBeenCalledExactlyOnceWith(ROKAS);
  });

  it('greets the account and lists the cards it trains, in their order (R-244, R-251)', async () => {
    server.cards.mockResolvedValue([card('b'), card('a'), card('t', true)]);
    server.offers.mockResolvedValue([OFFER]);
    expect(await todayPage(ROKAS, readLinkedQuery({}))).toEqual({
      displayName: 'Rokas',
      summary: SUMMARY,
      paceHint: null,
      // Teaching material is not trained, so Today does not list it (R-221).
      cards: [card('b'), card('a')],
      offers: [OFFER],
      linked: null,
    });
    // Every part is the session account's, read once (no second session read).
    expect(server.summary).toHaveBeenCalledExactlyOnceWith(ROKAS);
    expect(server.cards).toHaveBeenCalledExactlyOnceWith(ROKAS);
    expect(server.offers).toHaveBeenCalledExactlyOnceWith(ROKAS);
  });

  it('has no cards when the account trains nothing', async () => {
    server.cards.mockResolvedValue([card('t', true)]);
    expect((await todayPage(ROKAS, readLinkedQuery({}))).cards).toEqual([]);
  });

  describe('the linked notice after accepting an invite (R-234)', () => {
    const RIMANTAS: LinkedAccount = {
      id: 'c1',
      displayName: 'Rimantas',
      linkedAt: NOW,
      groups: [
        { id: 'g0', name: 'Seniors' },
        { id: 'g1', name: 'Juniors 2026' },
      ],
    };
    const ONA: LinkedAccount = {
      id: 'c2',
      displayName: 'Ona',
      linkedAt: NOW,
      groups: [{ id: 'g2', name: 'Ona group' }],
    };

    /** The notice for Today's query, read as the page reads it. */
    const linkedOf = async (params: {
      linked?: string | string[];
      group?: string | string[];
    }): Promise<unknown> =>
      (await todayPage(ROKAS, readLinkedQuery(params))).linked;

    it("names the coach and the group from the session account's own links", async () => {
      server.coaches.mockResolvedValue([ONA, RIMANTAS]);
      expect(await linkedOf({ linked: 'c1', group: 'g1' })).toEqual({
        coachName: 'Rimantas',
        groupName: 'Juniors 2026',
      });
      expect(server.coaches).toHaveBeenCalledExactlyOnceWith(DB, 'rokas');
    });

    it('names no group the player is not in with that coach', async () => {
      server.coaches.mockResolvedValue([ONA, RIMANTAS]);
      expect(await linkedOf({ linked: 'c1', group: 'g2' })).toEqual({
        coachName: 'Rimantas',
        groupName: null,
      });
      expect(await linkedOf({ linked: 'c1' })).toEqual({
        coachName: 'Rimantas',
        groupName: null,
      });
    });

    it("names no group the player left, or one the address repeats: only the player's own memberships, from one param", async () => {
      // playerCoaches lists only the groups the player is in now, so a
      // group of that coach the player left is not among them.
      server.coaches.mockResolvedValue([RIMANTAS]);
      expect(await linkedOf({ linked: 'c1', group: 'g-left' })).toEqual({
        coachName: 'Rimantas',
        groupName: null,
      });
      expect(await linkedOf({ linked: 'c1', group: ['g1', 'g1'] })).toEqual({
        coachName: 'Rimantas',
        groupName: null,
      });
    });

    it('names no one the player is not linked with', async () => {
      server.coaches.mockResolvedValue([ONA]);
      expect(await linkedOf({ linked: 'c1', group: 'g1' })).toBeNull();
    });

    it('reads no coaches without a single `linked` param', async () => {
      expect(await linkedOf({})).toBeNull();
      expect(await linkedOf({ linked: ['c1', 'c2'] })).toBeNull();
      expect(await linkedOf({ group: 'g1' })).toBeNull();
      expect(server.coaches).not.toHaveBeenCalled();
    });
  });
});
