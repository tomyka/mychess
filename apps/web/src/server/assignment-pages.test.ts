// @vitest-environment node
import type {
  AssignedRepertoire,
  ChangesSince,
  OpenForkOffer,
} from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON } from '../../test/fixtures/repertoires';
import {
  assignedManageData,
  assignedRepertoireData,
  todayForkOffers,
} from './assignment-pages';
import { variationNamesOf } from './variation-names';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const DB = { name: 'the db' };
const NOW = new Date('2026-10-20T08:00:00Z');

/** The error the mocked `notFound` throws. */
class NotFound extends Error {}

const server = vi.hoisted(() => ({
  assigned:
    vi.fn<
      (db: unknown, playerId: string, id: string, now: Date) => Promise<unknown>
    >(),
  changes: vi.fn<(db: unknown, request: unknown) => Promise<unknown>>(),
  offers: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@mychess/db', () => ({
  assignedRepertoireForPlayer: server.assigned,
  changesSince: server.changes,
  openForkOffers: server.offers,
}));

vi.mock('./db', () => ({ getDb: () => DB }));

// The session player; requireOnboarded's redirects are session.ts's own.
vi.mock('./session', () => ({
  requireOnboarded: () =>
    Promise.resolve({ id: 'rokas', displayName: 'Rokas' }),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound();
  },
}));

const GRAPH = graphOf(LONDON);

/** Rokas's London as his coach Jonas assigned it, with Rokas's note. */
const ASSIGNED: AssignedRepertoire = {
  repertoire: {
    id: ID,
    ownerId: 'jonas',
    side: 'white',
    name: 'Londono sistema',
    version: 4,
    createdAt: NOW,
    updatedAt: NOW,
  },
  graph: GRAPH,
  coachName: 'Jonas',
  personalNotes: { 'k|d4': 'Mano planas' },
  paused: true,
  deadline: '2026-10-19',
  overdue: true,
};

const CHANGES: ChangesSince = {
  changes: {
    added: [{ moveKey: 'k|d4', variationId: 'c1' }],
    removed: [],
    commentsChanged: 2,
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.assigned.mockReset().mockResolvedValue(ASSIGNED);
  server.changes.mockReset().mockResolvedValue(CHANGES);
  return () => {
    vi.useRealTimers();
  };
});

describe('assignedRepertoireData', () => {
  it('loads the repertoire for the session player as of now, with what changed since their last visit', async () => {
    const data = await assignedRepertoireData(ID);
    expect(server.assigned).toHaveBeenCalledWith(DB, 'rokas', ID, NOW);
    // Only the changes up to the version shown: they match the graph.
    expect(server.changes).toHaveBeenCalledWith(DB, {
      playerId: 'rokas',
      repertoireId: ID,
      upToVersion: 4,
    });
    expect(data).toEqual({
      repertoire: {
        id: ID,
        name: 'Londono sistema',
        side: 'white',
        version: 4,
      },
      coachName: 'Jonas',
      graph: GRAPH,
      notes: { 'k|d4': 'Mano planas' },
      paused: true,
      deadline: '2026-10-19',
      overdue: true,
      names: variationNamesOf(GRAPH),
      changes: CHANGES.changes,
    });
  });

  it('is 404 for an id that is not a uuid, before reading anything', async () => {
    for (const raw of ['not-a-uuid', '', undefined, 42])
      await expect(assignedRepertoireData(raw)).rejects.toBeInstanceOf(
        NotFound,
      );
    expect(server.assigned).not.toHaveBeenCalled();
  });

  it('is 404 when the repertoire is not assigned to the session player now', async () => {
    server.assigned.mockResolvedValue(undefined);
    await expect(assignedRepertoireData(ID)).rejects.toBeInstanceOf(NotFound);
  });

  it('shows no changes, not a 404, when the assignment ended between the two reads (the layout decided, #331)', async () => {
    server.changes.mockResolvedValue(undefined);
    const data = await assignedRepertoireData(ID);
    expect(data.changes).toEqual({
      added: [],
      removed: [],
      commentsChanged: 0,
    });
    expect(data.repertoire.id).toBe(ID);
  });
});

describe('assignedManageData', () => {
  it('reads the assignment for the session player as of now: its id, name and pause, and nothing of what changed', async () => {
    expect(await assignedManageData(ID)).toEqual({
      repertoire: { id: ID, name: 'Londono sistema' },
      paused: true,
    });
    expect(server.assigned).toHaveBeenCalledWith(DB, 'rokas', ID, NOW);
    expect(server.changes).not.toHaveBeenCalled();
  });

  it('is 404 as the page is: a malformed id read nowhere, one not assigned now', async () => {
    await expect(assignedManageData('not-a-uuid')).rejects.toBeInstanceOf(
      NotFound,
    );
    expect(server.assigned).not.toHaveBeenCalled();
    server.assigned.mockResolvedValue(undefined);
    await expect(assignedManageData(ID)).rejects.toBeInstanceOf(NotFound);
  });
});

const OFFER: OpenForkOffer = {
  id: 'o-1',
  repertoireId: null,
  name: 'Karo-Kan gynyba: pagrindai',
  side: 'black',
  coachName: 'Rimantas',
  reason: 'deleted',
  expiresAt: NOW,
  daysLeft: 12,
};

/**
 * Gabija, the account the page already read; not the mocked session
 * (Rokas), so a loader is seen reading for the account it is given.
 */
const GABIJA: Account = {
  id: 'gabija',
  email: 'gabija@example.test',
  emailVerified: true,
  displayName: 'Gabija',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

describe('todayForkOffers', () => {
  it('reads the given player’s open fork offers, now (R-44)', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    try {
      server.offers.mockResolvedValue([OFFER]);
      expect(await todayForkOffers(GABIJA)).toEqual([
        {
          id: 'o-1',
          name: 'Karo-Kan gynyba: pagrindai',
          coachName: 'Rimantas',
          daysLeft: 12,
        },
      ]);
      expect(server.offers).toHaveBeenCalledExactlyOnceWith(DB, 'gabija', NOW);
    } finally {
      vi.useRealTimers();
    }
  });
});
