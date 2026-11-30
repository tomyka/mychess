import type { LoadedRepertoire, RepertoireListItem } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON as LONDON_PGN } from '../../test/fixtures/repertoires';
import {
  importTargets,
  ownRepertoires,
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
  assignedByMe: vi.fn<(db: unknown, coachId: string) => Promise<Set<string>>>(),
  personalNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  coachNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  forkNotes:
    vi.fn<(db: unknown, ownerId: string, id: string) => Promise<unknown>>(),
  training: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
}));

// The owner-filtered read: the db returns nothing for a repertoire the
// account does not own, one only assigned to it included.
vi.mock('@mychess/db', () => ({
  listRepertoires: server.list,
  coachAssigneeCounts: server.counts,
  loadRepertoire: server.load,
  playerCoaches: server.coaches,
  sharedCoachIds: server.shared,
  assignedByMe: server.assignedByMe,
  listPersonalNotes: server.personalNotes,
  coachNotesOn: server.coachNotes,
  forkCoachNotesOn: server.forkNotes,
}));
// Which counts it reads, and for whom, is the training loader's own test.
vi.mock('./training', () => ({ repertoireTraining: server.training }));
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
    chapters: 2,
    moves: 21,
    updatedAt: NOW,
    forkedFrom: null,
  },
  {
    id: FORK,
    side: 'black',
    name: 'Karo-Kan gynyba',
    chapters: 4,
    moves: 96,
    updatedAt: NOW,
    forkedFrom: { repertoireId: LONDON, coachName: 'Jonas' },
  },
];

beforeEach(() => {
  server.list.mockReset().mockResolvedValue(ITEMS);
  // London reaches three players (the db and domain count them, #395).
  server.counts.mockReset().mockResolvedValue(new Map([[LONDON, 3]]));
  // London is assigned to three players (R-230's teaching material).
  server.assignedByMe.mockReset().mockResolvedValue(new Set([LONDON]));
});

/** An onboarded account; a coach from `coachSince` when it is not null. */
const accountOf = (id: string, coachSince: Date | null): Account => ({
  id,
  email: `${id}@example.test`,
  emailVerified: true,
  displayName: id,
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince,
  createdAt: NOW,
});

/** Rokas, a player. */
const ROKAS = accountOf('rokas', null);
/** Jonas, a coach. */
const JONAS = accountOf('jonas', NOW);

describe('ownRepertoires', () => {
  it("lists the account's own repertoires, a fork named by its coach", async () => {
    expect(await ownRepertoires(ROKAS)).toEqual([
      {
        id: LONDON,
        side: 'white',
        name: 'Londono sistema',
        chapters: 2,
        moves: 21,
        updatedAt: NOW,
        forkCoachName: null,
        assignedTo: 0,
        teaching: false,
      },
      {
        id: FORK,
        side: 'black',
        name: 'Karo-Kan gynyba',
        chapters: 4,
        moves: 96,
        updatedAt: NOW,
        forkCoachName: 'Jonas',
        assignedTo: 0,
        teaching: false,
      },
    ]);
    expect(server.list).toHaveBeenCalledExactlyOnceWith(DB, 'rokas');
  });

  it('reads no assignee count nor assignment for an account that is not a coach', async () => {
    await ownRepertoires(ROKAS);
    expect(server.counts).not.toHaveBeenCalled();
    expect(server.assignedByMe).not.toHaveBeenCalled();
  });

  it("marks a coach's repertoire assigned to anyone as teaching material, one assigned only to an empty group included (R-230)", async () => {
    const GROUP_ONLY = '5e2d9c1a-7b3f-4a6e-8c0d-1f2e3a4b5c6d';
    server.list.mockResolvedValue([
      ...ITEMS,
      {
        id: GROUP_ONLY,
        side: 'white',
        name: 'Italų partija',
        chapters: 1,
        moves: 12,
        updatedAt: NOW,
        forkedFrom: null,
      },
    ]);
    // London is with three players; the Italian only with a group that has
    // no members yet, so no player has it but it is assigned.
    server.assignedByMe.mockResolvedValue(new Set([LONDON, GROUP_ONLY]));
    const items = await ownRepertoires(JONAS);
    expect(
      items.map((item) => [item.id, item.assignedTo, item.teaching]),
    ).toEqual([
      [LONDON, 3, true],
      [FORK, 0, false],
      [GROUP_ONLY, 0, true],
    ]);
    expect(server.assignedByMe).toHaveBeenCalledExactlyOnceWith(DB, 'jonas');
  });

  it("gives a coach's repertoire how many distinct players it reaches, in one read for all of them (R-225, #395)", async () => {
    const items = await ownRepertoires(JONAS);
    expect(items.map((item) => [item.id, item.assignedTo])).toEqual([
      [LONDON, 3],
      [FORK, 0],
    ]);
    // The given coach's id, never one from the request.
    expect(server.counts).toHaveBeenCalledExactlyOnceWith(DB, 'jonas');
  });

  it('shows a count only on teaching material, and reads none when the coach assigned nothing', async () => {
    // A count for a repertoire not assigned by the coach is not shown.
    server.counts.mockResolvedValue(new Map([[FORK, 2]]));
    server.assignedByMe.mockResolvedValue(new Set());
    const items = await ownRepertoires(JONAS);
    expect(items.map((item) => [item.id, item.assignedTo])).toEqual([
      [LONDON, 0],
      [FORK, 0],
    ]);
    expect(server.counts).not.toHaveBeenCalled();
  });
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
  });
});
