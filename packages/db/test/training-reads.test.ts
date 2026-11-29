import { grade, startReview, type ReviewState } from '@mychess/chess';
import { DEFAULT_TRAINING_SETTINGS } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  assign,
  learnedByRepertoireBetween,
  repertoireNewPerDay,
  setRepertoireNewPerDay,
  unassign,
  trackedKeys,
  pauseAssignment,
  reviewsOf,
  setTrainingSettings,
  trainingEntries,
  trainingSettings,
} from '../src';
import { assignmentPlayers } from '../src/assignment-schema';
import { useTestDatabase } from '../src/testing';
import { seedCoach, seedLink, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { countStatements } from './support/statements';
import { writeReview } from './support/training';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-10-20T09:00:00Z');
const LATER = new Date('2026-10-21T09:00:00Z');
const DAY_MS = 86_400_000;

const accountRow = async (id: string): Promise<unknown> =>
  (await client.query('select updated_at from accounts where id = $1', [id]))
    .rows[0];

describe('trainingSettings', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
  });

  it('gives a fresh account the defaults (R-62, R-146)', async () => {
    expect(await trainingSettings(db, 'p')).toEqual(DEFAULT_TRAINING_SETTINGS);
  });

  it('gives the defaults for an account that does not exist', async () => {
    expect(await trainingSettings(db, 'nobody')).toEqual(
      DEFAULT_TRAINING_SETTINGS,
    );
  });

  it('reads back what setTrainingSettings wrote, and stamps the account', async () => {
    const settings = { sessionSize: 40, newPerDay: 0, learnArrows: false };
    await setTrainingSettings(db, 'p', settings, NOW);
    expect(await trainingSettings(db, 'p')).toEqual(settings);
    expect(await accountRow('p')).toEqual({ updated_at: NOW });
  });

  it('gives a fresh account arrows on (R-205)', async () => {
    expect((await trainingSettings(db, 'p')).learnArrows).toBe(true);
  });

  it('turns arrows back on (R-205)', async () => {
    const off = { sessionSize: 20, newPerDay: 10, learnArrows: false };
    await setTrainingSettings(db, 'p', off, NOW);
    await setTrainingSettings(db, 'p', { ...off, learnArrows: true }, LATER);
    expect(await trainingSettings(db, 'p')).toEqual({
      ...off,
      learnArrows: true,
    });
  });

  it("writes only the player's own settings", async () => {
    await seedPlayer(db, 'q', 'q@example.lt');
    await setTrainingSettings(
      db,
      'p',
      { sessionSize: 40, newPerDay: 0, learnArrows: false },
      NOW,
    );
    expect(await trainingSettings(db, 'q')).toEqual(DEFAULT_TRAINING_SETTINGS);
  });
});

/** A Review learned at NOW, lapsed twice and passed once after. */
function drilled(key: string): ReviewState {
  const first = grade(startReview(key, NOW), 'lapse', LATER);
  const second = grade(first, 'lapse', new Date(LATER.getTime() + DAY_MS));
  return grade(second, 'pass', new Date(LATER.getTime() + 3 * DAY_MS));
}

describe('reviewsOf', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
  });

  it('reads a Review back equal to the one written, lapses in order', async () => {
    const review = drilled('k1');
    expect(review.lapses).toHaveLength(2);
    await writeReview(db, 'p', review, { learnedAt: NOW });
    expect(await reviewsOf(db, 'p')).toEqual(
      new Map([['k1', { review, learnedAt: NOW, skippedAt: null }]]),
    );
  });

  it("reads only the player's own Reviews, skipped ones too", async () => {
    const skipped = startReview('k2', NOW);
    await writeReview(db, 'p', skipped, { skippedAt: NOW });
    await writeReview(db, 'q', startReview('k3', NOW), { learnedAt: NOW });
    expect(await reviewsOf(db, 'p')).toEqual(
      new Map([['k2', { review: skipped, learnedAt: null, skippedAt: NOW }]]),
    );
  });
});

describe('trackedKeys (R-129, R-181)', () => {
  beforeEach(async () => {
    for (const id of ['p', 'q', 'r']) {
      await seedPlayer(db, id, `${id}@example.lt`);
    }
  });

  it('gives each player their tracked keys, learned and skipped, and only theirs', async () => {
    await writeReview(db, 'p', startReview('a', NOW), { learnedAt: NOW });
    await writeReview(db, 'p', startReview('b', NOW), { skippedAt: NOW });
    await writeReview(db, 'q', startReview('c', NOW), { learnedAt: NOW });
    await writeReview(db, 'r', startReview('d', NOW), { learnedAt: NOW });
    expect(await trackedKeys(db, ['p', 'q', 'n'])).toEqual(
      new Map([
        ['p', new Set(['a', 'b'])],
        ['q', new Set(['c'])],
        ['n', new Set()],
      ]),
    );
  });

  it('reads only the keys asked for, when given', async () => {
    await writeReview(db, 'p', startReview('a', NOW), { learnedAt: NOW });
    await writeReview(db, 'p', startReview('b', NOW), { skippedAt: NOW });
    await writeReview(db, 'q', startReview('c', NOW), { learnedAt: NOW });
    expect(await trackedKeys(db, ['p', 'q'], ['b', 'c', 'z'])).toEqual(
      new Map([
        ['p', new Set(['b'])],
        ['q', new Set(['c'])],
      ]),
    );
    expect(await trackedKeys(db, ['p'], [])).toEqual(
      new Map([['p', new Set()]]),
    );
  });

  it('reads nothing for no players', async () => {
    await writeReview(db, 'p', startReview('a', NOW), { learnedAt: NOW });
    expect(await trackedKeys(db, [])).toEqual(new Map());
  });
});

describe('learnedByRepertoireBetween (R-147, R-238)', () => {
  const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
  const PGN = graphOf('1. d4 d5 *');
  let a = '';
  let b = '';
  let theirs = '';

  /** p learned `key` at `hours` after NOW, taught by `repertoireId`. */
  const learnedIn = (repertoireId: string, key: string, hours: number) =>
    writeReview(db, 'p', startReview(key, NOW), {
      learnedAt: at(hours),
      learnedFromRepertoireId: repertoireId,
    });

  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    const mine = { ownerId: 'p', side: 'white', graph: PGN, now: NOW } as const;
    a = await newRepertoire(db, { ...mine, name: 'A' });
    b = await newRepertoire(db, { ...mine, name: 'B' });
    theirs = await newRepertoire(db, { ...mine, ownerId: 'q', name: 'Q' });
  });

  it('counts moves learned in [from, to) by the repertoire that taught them', async () => {
    await learnedIn(a, 'start', 0);
    await learnedIn(a, 'inside', 5);
    await learnedIn(b, 'other', 5);
    await learnedIn(a, 'before', -1);
    await learnedIn(a, 'end', 24);
    await writeReview(db, 'p', startReview('skipped', NOW), {
      skippedAt: at(5),
    });
    await writeReview(db, 'q', startReview('theirs', NOW), {
      learnedAt: at(5),
      learnedFromRepertoireId: theirs,
    });
    expect(await learnedByRepertoireBetween(db, 'p', at(0), at(24))).toEqual(
      new Map([
        [a, 2],
        [b, 1],
      ]),
    );
  });

  it('counts a move learned in no repertoire (before #405) against none', async () => {
    await writeReview(db, 'p', startReview('old', NOW), { learnedAt: at(1) });
    expect(await learnedByRepertoireBetween(db, 'p', at(0), at(24))).toEqual(
      new Map(),
    );
  });
});

describe("a repertoire's own new moves a day (R-238)", () => {
  const PGN = graphOf('1. d4 d5 *');
  let a = '';
  let b = '';

  const repertoireOf = (ownerId: string, name: string) =>
    newRepertoire(db, { ownerId, side: 'white', name, graph: PGN, now: NOW });

  /** c assigns `repertoireId` to p; the assignment's id. */
  async function assignToP(repertoireId: string): Promise<string> {
    const done = await assign(
      db,
      {
        coachId: 'c',
        repertoireId,
        target: { kind: 'player', playerId: 'p' },
        deadline: null,
      },
      NOW,
    );
    expect(done.ok).toBe(true);
    const { rows } = await client.query(
      'select id from assignments where repertoire_id = $1',
      [repertoireId],
    );
    const [row] = z.array(z.object({ id: z.string() })).parse(rows);
    return row?.id ?? '';
  }

  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await seedLink(db, 'c', 'p');
    a = await repertoireOf('p', 'A');
    b = await repertoireOf('p', 'B');
  });

  it('gives no numbers to a player who set none', async () => {
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map());
  });

  it('stores, reads and clears a repertoire’s own number', async () => {
    await setRepertoireNewPerDay(
      db,
      'p',
      new Map([
        [a, 3],
        [b, 0],
      ]),
      NOW,
    );
    expect(await repertoireNewPerDay(db, 'p')).toEqual(
      new Map([
        [a, 3],
        [b, 0],
      ]),
    );
    await setRepertoireNewPerDay(
      db,
      'p',
      new Map([
        [a, null],
        [b, 5],
      ]),
      LATER,
    );
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map([[b, 5]]));
    const { rows } = await client.query(
      'select updated_at from repertoire_training_settings',
    );
    expect(rows).toEqual([{ updated_at: LATER }]);
  });

  it('ignores a repertoire the player does not train', async () => {
    const theirs = await repertoireOf('q', 'Q');
    await setRepertoireNewPerDay(db, 'p', new Map([[theirs, 4]]), NOW);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map());
    const { rows } = await client.query(
      'select count(*)::int as n from repertoire_training_settings',
    );
    expect(rows).toEqual([{ n: 0 }]);
  });

  it("reads only the player's own numbers", async () => {
    const theirs = await repertoireOf('q', 'Q');
    await setRepertoireNewPerDay(db, 'q', new Map([[theirs, 4]]), NOW);
    await setRepertoireNewPerDay(db, 'p', new Map([[a, 2]]), NOW);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map([[a, 2]]));
    expect(await repertoireNewPerDay(db, 'q')).toEqual(new Map([[theirs, 4]]));
  });

  it('keeps the number of a paused assignment, which the player still trains', async () => {
    const assigned = await repertoireOf('c', 'C');
    await assignToP(assigned);
    const paused = await pauseAssignment(
      db,
      { playerId: 'p', repertoireId: assigned, paused: true },
      NOW,
    );
    expect(paused.ok).toBe(true);
    await setRepertoireNewPerDay(db, 'p', new Map([[assigned, 7]]), NOW);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(
      new Map([[assigned, 7]]),
    );
  });

  it('saves with the settings in the caller’s transaction, and rolls back with it', async () => {
    const settings = { sessionSize: 40, newPerDay: 0, learnArrows: false };
    await db.transaction(async (tx) => {
      await setTrainingSettings(tx, 'p', settings, NOW);
      await setRepertoireNewPerDay(tx, 'p', new Map([[a, 3]]), NOW);
    });
    expect(await trainingSettings(db, 'p')).toEqual(settings);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map([[a, 3]]));

    const failed = db.transaction(async (tx) => {
      await setTrainingSettings(tx, 'p', { ...settings, newPerDay: 9 }, LATER);
      await setRepertoireNewPerDay(tx, 'p', new Map([[a, 8]]), LATER);
      throw new Error('a later write failed');
    });
    await expect(failed).rejects.toThrow('a later write failed');
    expect(await trainingSettings(db, 'p')).toEqual(settings);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map([[a, 3]]));
  });

  it('reads only repertoires the player trains now', async () => {
    const assigned = await repertoireOf('c', 'C');
    const assignmentId = await assignToP(assigned);
    await setRepertoireNewPerDay(db, 'p', new Map([[assigned, 7]]), NOW);
    const done = await unassign(db, { coachId: 'c', assignmentId }, NOW);
    expect(done.ok).toBe(true);
    expect(await repertoireNewPerDay(db, 'p')).toEqual(new Map());
  });
});

describe('trainingEntries (R-145)', () => {
  const PGN = '1. d4 d5 2. Bf4 Nf6 *';

  const repertoireOf = (ownerId: string, name: string, now = NOW) =>
    newRepertoire(db, {
      ownerId,
      side: 'white',
      name,
      graph: graphOf(PGN),
      now,
    });

  async function assignToP(
    repertoireId: string,
    deadline: string | null,
  ): Promise<void> {
    const done = await assign(
      db,
      {
        coachId: 'c',
        repertoireId,
        target: { kind: 'player', playerId: 'p' },
        deadline,
      },
      NOW,
    );
    expect(done.ok).toBe(true);
  }

  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedLink(db, 'c', 'p');
  });

  it('orders deadline assignments, then other assignments, then own repertoires', async () => {
    const own = await repertoireOf('p', 'Mano');
    const open = await repertoireOf('c', 'Be termino');
    const due = await repertoireOf('c', 'Su terminu');
    await assignToP(open, null);
    await assignToP(due, '2026-11-01');
    expect(await trainingEntries(db, 'p')).toMatchObject([
      {
        kind: 'assigned',
        deadline: '2026-11-01',
        name: 'Su terminu',
        side: 'white',
        repertoire: { id: due, active: true },
      },
      {
        kind: 'assigned',
        deadline: null,
        name: 'Be termino',
        repertoire: { id: open, active: true },
      },
      {
        kind: 'own',
        deadline: null,
        name: 'Mano',
        side: 'white',
        repertoire: { id: own, active: true },
      },
    ]);
  });

  it('carries each repertoire with its graph and its place in trainingRepertoires', async () => {
    const older = await repertoireOf('p', 'Senas', NOW);
    const newer = await repertoireOf('p', 'Naujas', LATER);
    const assigned = await repertoireOf('c', 'Trenerio');
    await assignToP(assigned, null);
    const entries = await trainingEntries(db, 'p');
    expect(entries.map((e) => [e.repertoire.id, e.kind, e.position])).toEqual([
      [assigned, 'assigned', 2],
      [older, 'own', 0],
      [newer, 'own', 1],
    ]);
    expect(entries[0]?.repertoire.graph).toEqual(graphOf(PGN));
  });

  it("names an assigned repertoire's coach, the repertoire's owner; an own one none (#338)", async () => {
    await seedCoach(db, 'c2', 'c2@example.lt');
    await seedLink(db, 'c2', 'p');
    const own = await repertoireOf('p', 'Mano');
    const fromC = await repertoireOf('c', 'Trenerio');
    const fromC2 = await repertoireOf('c2', 'Kito trenerio');
    await assignToP(fromC, null);
    const done = await assign(
      db,
      {
        coachId: 'c2',
        repertoireId: fromC2,
        target: { kind: 'player', playerId: 'p' },
        deadline: null,
      },
      NOW,
    );
    expect(done.ok).toBe(true);
    const entries = await trainingEntries(db, 'p');
    expect(
      entries
        .map((e) => [e.repertoire.id, e.coachName])
        .sort(([a = ''], [b = '']) => String(a).localeCompare(String(b))),
    ).toEqual(
      [
        [own, null],
        [fromC, 'Name c'],
        [fromC2, 'Name c2'],
      ].sort(([a = ''], [b = '']) => String(a).localeCompare(String(b))),
    );
  });

  it('reads as many statements for two assigning coaches as for one', async () => {
    await seedCoach(db, 'c2', 'c2@example.lt');
    await seedLink(db, 'c2', 'p');
    await assignToP(await repertoireOf('c', 'Pirmas'), null);
    const second = await repertoireOf('c', 'Antras');
    await assignToP(second, null);
    const oneCoach = await countStatements(() => trainingEntries(db, 'p'));
    await client.query('delete from assignments where repertoire_id = $1', [
      second,
    ]);
    const third = await repertoireOf('c2', 'Trečias');
    const done = await assign(
      db,
      {
        coachId: 'c2',
        repertoireId: third,
        target: { kind: 'player', playerId: 'p' },
        deadline: null,
      },
      NOW,
    );
    expect(done.ok).toBe(true);
    const twoCoaches = await countStatements(() => trainingEntries(db, 'p'));
    expect(twoCoaches).toBe(oneCoach);
  });

  it('keeps a paused assignment, inactive (R-46)', async () => {
    const paused = await repertoireOf('c', 'Pristabdytas');
    await assignToP(paused, null);
    const done = await pauseAssignment(
      db,
      { playerId: 'p', repertoireId: paused, paused: true },
      NOW,
    );
    expect(done.ok).toBe(true);
    expect(await trainingEntries(db, 'p')).toMatchObject([
      { kind: 'assigned', repertoire: { id: paused, active: false } },
    ]);
  });

  it('leaves out a forked assignment (R-128)', async () => {
    const forked = await repertoireOf('c', 'Atšakotas');
    await assignToP(forked, null);
    await db
      .insert(assignmentPlayers)
      .values({ playerId: 'p', repertoireId: forked, forkedAt: NOW });
    expect(await trainingEntries(db, 'p')).toEqual([]);
  });

  it("leaves out another player's repertoires", async () => {
    await seedPlayer(db, 'q', 'q@example.lt');
    await repertoireOf('q', 'Kito');
    expect(await trainingEntries(db, 'p')).toEqual([]);
  });
});
