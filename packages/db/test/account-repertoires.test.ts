/**
 * Every repertoire an account has, for its cards on My repertoires and
 * Today (R-241 to R-252, #413): one read, in the same snapshot as its
 * all-repertoire training snapshot, filtered by the account.
 */
import { startReview } from '@mychess/chess';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  accountRepertoires,
  assign,
  pauseAssignment,
  playerAssignments,
  trainingSnapshot,
} from '../src';
import { useTestDatabase } from '../src/testing';
import { trainingEntries } from '../src/training/entries';
import { seedCoach, seedGroup, seedLink, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { statementsOf } from './support/statements';
import { keysOf, writeReview } from './support/training';

const { db } = useTestDatabase();

const NOW = new Date('2026-11-30T08:00:00Z');
const QUEENS = graphOf('1. d4 d5 2. Bf4 Nf6 *');
const KINGS = graphOf('1. e4 e5 2. Nf3 Nc6 *', 'black');
const ALL = { kind: 'all' } as const;

const repertoireOf = (
  ownerId: string,
  name: string,
  graph = QUEENS,
  forkedFrom?: { repertoireId: string | null; coachName: string },
) =>
  newRepertoire(db, {
    ownerId,
    side: graph.side,
    name,
    graph,
    now: NOW,
    ...(forkedFrom === undefined ? {} : { forkedFrom }),
  });

async function assignTo(
  repertoireId: string,
  target:
    { kind: 'player'; playerId: string } | { kind: 'group'; groupId: string },
  deadline: string | null = null,
): Promise<void> {
  const done = await assign(
    db,
    { coachId: 'c', repertoireId, target, deadline },
    NOW,
  );
  expect(done.ok).toBe(true);
}

describe('accountRepertoires', () => {
  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await seedLink(db, 'c', 'p');
  });

  it('carries the all-repertoire training snapshot', async () => {
    await repertoireOf('p', 'Mano');
    await assignTo(await repertoireOf('c', 'Trenerio', KINGS), {
      kind: 'player',
      playerId: 'p',
    });
    const read = await accountRepertoires(db, 'p', NOW);
    expect(read.snapshot).toEqual(await trainingSnapshot(db, 'p', ALL, NOW));
  });

  it('hands over what the account trains, as trainingEntries reads it, teaching material too (#499)', async () => {
    const taught = await repertoireOf('c', 'Mokomasis', KINGS);
    await assignTo(taught, { kind: 'player', playerId: 'p' });
    await repertoireOf('c', 'Savas');
    const read = await accountRepertoires(db, 'c', NOW);
    expect(read.trained).toEqual(
      (await trainingEntries(db, 'c')).map((entry) => entry.repertoire),
    );
    expect(read.trained.map((r) => r.id)).toContain(taught);
    expect(read.trained).toHaveLength(2);
  });

  it('gives an own repertoire its listing facts and graph, a fork its coach', async () => {
    const mine = await repertoireOf('p', 'Mano');
    const fork = await repertoireOf('p', 'Kopija', KINGS, {
      repertoireId: null,
      coachName: 'Rimantas',
    });
    const { repertoires } = await accountRepertoires(db, 'p', NOW);
    // Created at the same instant: oldest first, then by id, so any order.
    expect(repertoires).toHaveLength(2);
    expect(repertoires).toEqual(
      expect.arrayContaining([
        {
          kind: 'own',
          id: mine,
          name: 'Mano',
          side: 'white',
          variations: QUEENS.variations.length,
          moves: QUEENS.moves.length,
          graph: QUEENS,
          updatedAt: NOW,
          forkCoachName: null,
          assignedTo: 0,
        },
        expect.objectContaining({
          kind: 'own',
          id: fork,
          side: 'black',
          graph: KINGS,
          forkCoachName: 'Rimantas',
        }),
      ]),
    );
    expect(QUEENS.moves.length).toBeGreaterThan(0);
  });

  it('gives an assignment its coach, deadline and badges, as the player’s list does', async () => {
    const kings = await repertoireOf('c', 'Trenerio', KINGS);
    await assignTo(kings, { kind: 'player', playerId: 'p' }, '2026-12-10');
    const paused = await pauseAssignment(
      db,
      { playerId: 'p', repertoireId: kings, paused: true },
      NOW,
    );
    expect(paused.ok).toBe(true);
    const { repertoires } = await accountRepertoires(db, 'p', NOW);
    const [listed] = await playerAssignments(db, 'p', NOW);
    expect(repertoires).toEqual([
      {
        kind: 'assigned',
        id: kings,
        name: 'Trenerio',
        side: 'black',
        variations: KINGS.variations.length,
        moves: KINGS.moves.length,
        graph: KINGS,
        coachName: listed?.coachName,
        deadline: '2026-12-10',
        badges: listed?.badges,
      },
    ]);
    expect(listed?.badges.paused).toBe(true);
  });

  it('counts an assignment the player has tracked every move of as done, not overdue, as the player’s list does (R-129)', async () => {
    const kings = await repertoireOf('c', 'Trenerio', KINGS);
    const queens = await repertoireOf('c', 'Kitas');
    await assignTo(kings, { kind: 'player', playerId: 'p' }, '2026-12-10');
    await assignTo(queens, { kind: 'player', playerId: 'p' }, '2026-12-10');
    for (const key of keysOf(KINGS))
      await writeReview(db, 'p', startReview(key, NOW), { learnedAt: NOW });
    const after = new Date('2026-12-20T08:00:00Z');
    const { repertoires } = await accountRepertoires(db, 'p', after);
    const overdue = (id: string) =>
      repertoires.find((r) => r.id === id && r.kind === 'assigned');
    expect(overdue(kings)).toMatchObject({ badges: { overdue: false } });
    expect(overdue(queens)).toMatchObject({ badges: { overdue: true } });
    const listed = await playerAssignments(db, 'p', after);
    expect(
      new Map(
        repertoires.flatMap((r) =>
          r.kind === 'assigned' ? [[r.id, r.badges] as const] : [],
        ),
      ),
    ).toEqual(new Map(listed.map((one) => [one.repertoireId, one.badges])));
  });

  it('gives a coach’s teaching material its assignees and keeps it out of the snapshot’s entries (R-230, R-252)', async () => {
    const taught = await repertoireOf('c', 'Mokomasis', KINGS);
    const own = await repertoireOf('c', 'Savas');
    await assignTo(taught, { kind: 'player', playerId: 'p' });
    await assignTo(taught, {
      kind: 'group',
      groupId: await seedGroup(db, 'c', 'Grupė'),
    });
    const read = await accountRepertoires(db, 'c', NOW);
    expect(
      new Map(
        read.repertoires.map((r) => [r.id, r.kind === 'own' && r.assignedTo]),
      ),
    ).toEqual(
      new Map([
        [taught, 1],
        [own, 0],
      ]),
    );
    expect(read.snapshot.entries.map((e) => e.repertoire.id)).toEqual([own]);
    expect(read.snapshot.others.map((o) => o.id)).toEqual([taught]);
  });

  it('counts no assignee on teaching material assigned only to an empty group (R-230)', async () => {
    const taught = await repertoireOf('c', 'Mokomasis', KINGS);
    await assignTo(taught, {
      kind: 'group',
      groupId: await seedGroup(db, 'c', 'Tuščia'),
    });
    const read = await accountRepertoires(db, 'c', NOW);
    expect(read.repertoires).toMatchObject([
      { id: taught, kind: 'own', assignedTo: 0 },
    ]);
    expect(read.snapshot.others.map((o) => o.id)).toEqual([taught]);
  });

  it('reads only the account’s own repertoires and live assignments', async () => {
    await repertoireOf('q', 'Kito');
    const kings = await repertoireOf('c', 'Trenerio', KINGS);
    await assignTo(kings, { kind: 'player', playerId: 'p' });
    const theirs = await accountRepertoires(db, 'q', NOW);
    expect(theirs.repertoires.map((r) => r.name)).toEqual(['Kito']);
    expect(
      (await accountRepertoires(db, 'p', NOW)).repertoires.map((r) => r.id),
    ).toEqual([kings]);
  });

  it('reads in one repeatable-read transaction', async () => {
    await repertoireOf('p', 'Mano');
    const statements = await statementsOf(() =>
      accountRepertoires(db, 'p', NOW),
    );
    expect(statements[0]).toMatch(/^begin isolation level repeatable read/i);
    expect(statements.filter((s) => /^begin/i.test(s))).toHaveLength(1);
    expect(statements.at(-1)).toMatch(/^commit/i);
  });
});
