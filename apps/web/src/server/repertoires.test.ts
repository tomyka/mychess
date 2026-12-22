// @vitest-environment node
import type { LoadedRepertoire, RepertoireListItem } from '@mychess/db';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON as LONDON_PGN } from '../../test/fixtures/repertoires';
import {
  importTargets,
  repertoireManageData,
  repertoirePageData,
} from './repertoires';

const LONDON = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const FORK = '0b6c2a4e-1f3d-4e5a-8b7c-9d0e1f2a3b4c';
const DB = { name: 'the db' };
const NOW = new Date('2026-10-20T08:00:00Z');

/** The error the mocked `notFound` throws. */
class NotFound extends Error {}

const server = vi.hoisted(() => ({
  account: vi.fn<() => Promise<unknown>>(),
  list: vi.fn<(db: unknown, ownerId: string) => Promise<unknown>>(),
  counts:
    vi.fn<(db: unknown, coachId: string) => Promise<Map<string, number>>>(),
  load: vi.fn<
    (db: unknown, id: string, viewerId: string) => Promise<unknown>
  >(),
  coaches: vi.fn<(db: unknown, ownerId: string) => Promise<unknown>>(),
  shared:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<string[]>>(),
  personalNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  coachNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  forkNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  training: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  gaps: vi.fn<
    (read: {
      accountId: string;
      repertoireId: string;
      version: number;
      graph: unknown;
    }) => Promise<unknown>
  >(),
}));

// The owner-filtered read: the db returns nothing for a repertoire the
// account does not own, one only assigned to it included.
vi.mock('@mychess/db', () => ({
  listRepertoires: server.list,
  coachAssigneeCounts: server.counts,
  loadRepertoire: server.load,
  playerCoaches: server.coaches,
  sharedCoachIds: server.shared,
  listPersonalNotes: server.personalNotes,
  coachNotesOn: server.coachNotes,
  forkCoachNotesOn: server.forkNotes,
}));
// Which counts it reads, and for whom, is the training loader's own test.
vi.mock('./training', () => ({ repertoireTraining: server.training }));
// The gaps read itself is the db feature suite's.
vi.mock('./game-gaps', () => ({ repertoireGaps: server.gaps }));
vi.mock('./db', () => ({ getDb: () => DB }));
// The session account; requireOnboarded's redirects are session.ts's own.
vi.mock('./session', () => ({ requireOnboarded: server.account }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound();
  },
}));

const ITEMS: RepertoireListItem[] = [
  {
    id: LONDON,
    side: 'white',
    name: 'Londono sistema',
    variations: 2,
    moves: 21,
    updatedAt: NOW,
    forkedFrom: null,
  },
  {
    id: FORK,
    side: 'black',
    name: 'Karo-Kan gynyba',
    variations: 4,
    moves: 96,
    updatedAt: NOW,
    forkedFrom: { repertoireId: LONDON, coachName: 'Jonas' },
  },
];

beforeEach(() => {
  server.list.mockReset().mockResolvedValue(ITEMS);
  // London reaches three players (the db and domain count them, #395).
  server.counts.mockReset().mockResolvedValue(new Map([[LONDON, 3]]));
});

describe('importTargets', () => {
  it('offers the session account’s own repertoires by id, name and side, counting no assignees', async () => {
    server.account.mockResolvedValue({ id: 'jonas', coachSince: NOW });
    expect(await importTargets()).toEqual([
      { id: LONDON, name: 'Londono sistema', side: 'white' },
      { id: FORK, name: 'Karo-Kan gynyba', side: 'black' },
    ]);
    expect(server.list).toHaveBeenCalledExactlyOnceWith(DB, 'jonas');
    expect(server.counts).not.toHaveBeenCalled();
  });
});

/** Rokas's own London as the owner-filtered read gives it. */
const OWN: LoadedRepertoire = {
  repertoire: {
    id: LONDON,
    ownerId: 'rokas',
    side: 'white',
    name: 'Londono sistema',
    version: 2,
    createdAt: NOW,
    updatedAt: NOW,
  },
  graph: graphOf(LONDON_PGN),
};

describe('repertoireManageData', () => {
  beforeEach(() => {
    server.account.mockResolvedValue({ id: 'rokas', coachSince: null });
    server.load.mockReset().mockResolvedValue(OWN);
    server.coaches
      .mockReset()
      .mockResolvedValue([{ id: 'c-1', displayName: 'Dovydas', extra: 1 }]);
    server.shared.mockReset().mockResolvedValue(['c-1']);
  });

  it('reads the session account’s own repertoire for them: its id and name, and its sharing', async () => {
    expect(await repertoireManageData(LONDON)).toEqual({
      repertoire: { id: LONDON, name: 'Londono sistema' },
      sharing: {
        coaches: [{ id: 'c-1', displayName: 'Dovydas' }],
        sharedWith: ['c-1'],
      },
    });
    expect(server.load).toHaveBeenCalledWith(DB, LONDON, 'rokas');
    expect(server.coaches).toHaveBeenCalledWith(DB, 'rokas');
    expect(server.shared).toHaveBeenCalledWith(DB, 'rokas', LONDON);
  });

  it('is 404 for a malformed id, read nowhere', async () => {
    await expect(repertoireManageData('not-a-uuid')).rejects.toBeInstanceOf(
      NotFound,
    );
    expect(server.load).not.toHaveBeenCalled();
    expect(server.shared).not.toHaveBeenCalled();
  });

  it('is 404 for a repertoire the account only has by assignment, reading no sharing', async () => {
    server.load.mockResolvedValue(undefined);
    await expect(repertoireManageData(LONDON)).rejects.toBeInstanceOf(NotFound);
    expect(server.shared).not.toHaveBeenCalled();
  });

  it('is 404 when the domain refuses a repertoire someone else owns', async () => {
    server.load.mockResolvedValue({
      ...OWN,
      repertoire: { ...OWN.repertoire, ownerId: 'gabija' },
    });
    await expect(repertoireManageData(LONDON)).rejects.toBeInstanceOf(NotFound);
    expect(server.shared).not.toHaveBeenCalled();
  });
});

describe('repertoirePageData', () => {
  const ROKAS = { id: 'rokas', coachSince: null };
  const TRAINING = { standing: { kind: 'notStarted' }, trainable: null };
  const GAP = { fromKey: 'k', san: 'c5', games: 2, lastGameId: 'g-1' };
  const NOTE = {
    coachId: 'c-1',
    coachName: 'Dovydas',
    moveKey: 'k',
    text: 'Hi',
  };

  beforeEach(() => {
    server.account.mockReset().mockResolvedValue(ROKAS);
    server.load.mockReset().mockResolvedValue(OWN);
    server.personalNotes.mockReset().mockResolvedValue([]);
    server.coachNotes
      .mockReset()
      .mockResolvedValue([{ ...NOTE, updatedAt: NOW }]);
    server.forkNotes.mockReset().mockResolvedValue([]);
    server.training.mockReset().mockResolvedValue(TRAINING);
    server.gaps.mockReset().mockResolvedValue([GAP]);
  });

  it('gives the gaps of the session account’s own games in this repertoire (R-323)', async () => {
    const data = await repertoirePageData(LONDON);
    expect(data.gaps).toEqual([GAP]);
    // At the version read with the graph: the gaps are kept per version (#521).
    expect(server.gaps).toHaveBeenCalledExactlyOnceWith({
      accountId: 'rokas',
      repertoireId: LONDON,
      version: 2,
      graph: OWN.graph,
    });
  });

  it('gives the page all it shows, the session account’s training of it included, authenticating once (R-142)', async () => {
    const data = await repertoirePageData(LONDON);
    expect(data.repertoire).toMatchObject({ id: LONDON, version: 2 });
    expect(data.coachNotes).toEqual([NOTE]);
    expect(data.forkNotes).toEqual([]);
    expect(data.training).toBe(TRAINING);
    expect(server.training).toHaveBeenCalledExactlyOnceWith(ROKAS, LONDON);
    expect(server.account).toHaveBeenCalledOnce();
  });

  it('is 404 for a repertoire the account may not view, reading no training', async () => {
    server.load.mockResolvedValue(undefined);
    await expect(repertoirePageData(LONDON)).rejects.toBeInstanceOf(NotFound);
    expect(server.training).not.toHaveBeenCalled();
    expect(server.gaps).not.toHaveBeenCalled();
  });
});
