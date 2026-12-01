import {
  DEFAULT_TRAINING_SETTINGS,
  type PlayerTrainingSettings,
} from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  assign,
  pauseAssignment,
  saveTrainingSettings,
  trainingEntries,
  trainingSettings,
  unassign,
} from '../src';
import { assignmentPlayers } from '../src/assignment-schema';
import { useTestDatabase } from '../src/testing';
import { seedCoach, seedLink, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { statementsOf } from './support/statements';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-10-20T09:00:00Z');
const LATER = new Date('2026-10-21T09:00:00Z');

const LIMITS = { sessionSize: 40, variationsPerDay: 0, learnArrows: false };

/** The limits with each repertoire's own number as `own` gives it. */
const saved = (
  own: readonly (readonly [string, number | null])[] = [],
  limits = LIMITS,
): PlayerTrainingSettings => ({ ...limits, ownVariationsPerDay: new Map(own) });

const accountRow = async (id: string): Promise<unknown> =>
  (await client.query('select updated_at from accounts where id = $1', [id]))
    .rows[0];

/** Each repertoire's own number as Settings lists it, by id. */
const ownNumbers = async (playerId: string) =>
  new Map(
    (await trainingSettings(db, playerId)).repertoires.map((r) => [
      r.id,
      r.variationsPerDay,
    ]),
  );

const storedNumbers = async (): Promise<number> => {
  const { rows } = await client.query(
    'select count(*)::int as n from repertoire_training_settings',
  );
  return z.array(z.object({ n: z.number() })).parse(rows)[0]?.n ?? -1;
};

describe('trainingSettings: the limits (R-62, R-205, R-269)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
  });

  it('gives a fresh account the defaults, 1 variation a day, arrows on, and no repertoires', async () => {
    expect(await trainingSettings(db, 'p')).toEqual({
      settings: DEFAULT_TRAINING_SETTINGS,
      repertoires: [],
    });
    expect(DEFAULT_TRAINING_SETTINGS.learnArrows).toBe(true);
    expect(DEFAULT_TRAINING_SETTINGS.variationsPerDay).toBe(1);
  });

  it('stores 5 variations a day, the most (R-269)', async () => {
    await saveTrainingSettings(
      db,
      'p',
      saved([], { ...LIMITS, variationsPerDay: 5 }),
      NOW,
    );
    expect((await trainingSettings(db, 'p')).settings.variationsPerDay).toBe(5);
  });

  it('refuses 6 variations a day at the table, saving nothing', async () => {
    const failed = saveTrainingSettings(
      db,
      'p',
      saved([], { ...LIMITS, variationsPerDay: 6 }),
      NOW,
    );
    await expect(failed).rejects.toThrow();
    expect((await trainingSettings(db, 'p')).settings).toEqual(
      DEFAULT_TRAINING_SETTINGS,
    );
  });

  it('gives the defaults for an account that does not exist', async () => {
    expect(await trainingSettings(db, 'nobody')).toEqual({
      settings: DEFAULT_TRAINING_SETTINGS,
      repertoires: [],
    });
  });

  it('reads back what saveTrainingSettings wrote, and stamps the account', async () => {
    await saveTrainingSettings(db, 'p', saved(), NOW);
    expect((await trainingSettings(db, 'p')).settings).toEqual(LIMITS);
    expect(await accountRow('p')).toEqual({ updated_at: NOW });
  });

  it('turns arrows back on (R-205)', async () => {
    await saveTrainingSettings(db, 'p', saved(), NOW);
    await saveTrainingSettings(
      db,
      'p',
      saved([], { ...LIMITS, learnArrows: true }),
      LATER,
    );
    expect((await trainingSettings(db, 'p')).settings).toEqual({
      ...LIMITS,
      learnArrows: true,
    });
  });

  it("writes only the player's own settings", async () => {
    await seedPlayer(db, 'q', 'q@example.lt');
    await saveTrainingSettings(db, 'p', saved(), NOW);
    expect((await trainingSettings(db, 'q')).settings).toEqual(
      DEFAULT_TRAINING_SETTINGS,
    );
  });
});

describe('trainingSettings and saveTrainingSettings: each repertoire (R-238)', () => {
  const PGN = graphOf('1. d4 d5 *');
  let a = '';
  let b = '';

  const repertoireOf = (ownerId: string, name: string, now = NOW) =>
    newRepertoire(db, { ownerId, side: 'white', name, graph: PGN, now });

  /** c assigns `repertoireId` to p; the assignment's id. */
  async function assignToP(
    repertoireId: string,
    deadline: string | null = null,
  ): Promise<string> {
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
    const { rows } = await client.query(
      'select id from assignments where repertoire_id = $1',
      [repertoireId],
    );
    const [row] = z.array(z.object({ id: z.string() })).parse(rows);
    return row?.id ?? '';
  }

  async function pause(repertoireId: string): Promise<void> {
    const paused = await pauseAssignment(
      db,
      { playerId: 'p', repertoireId, paused: true },
      NOW,
    );
    expect(paused.ok).toBe(true);
  }

  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await seedLink(db, 'c', 'p');
    a = await repertoireOf('p', 'A');
    b = await repertoireOf('p', 'B', LATER);
  });

  it('lists every repertoire the player trains, in learn order, paused too, with its own number or none', async () => {
    const open = await repertoireOf('c', 'Be termino');
    const due = await repertoireOf('c', 'Su terminu');
    await assignToP(open);
    await assignToP(due, '2026-11-01');
    await pause(open);
    await saveTrainingSettings(
      db,
      'p',
      saved([
        [open, 4],
        [b, 0],
      ]),
      NOW,
    );
    const read = await trainingSettings(db, 'p');
    expect(read.repertoires).toEqual([
      {
        id: due,
        name: 'Su terminu',
        side: 'white',
        paused: false,
        variationsPerDay: null,
      },
      {
        id: open,
        name: 'Be termino',
        side: 'white',
        paused: true,
        variationsPerDay: 4,
      },
      {
        id: a,
        name: 'A',
        side: 'white',
        paused: false,
        variationsPerDay: null,
      },
      { id: b, name: 'B', side: 'white', paused: false, variationsPerDay: 0 },
    ]);
    expect(read.repertoires.map((r) => r.id)).toEqual(
      (await trainingEntries(db, 'p')).map((e) => e.repertoire.id),
    );
  });

  it('reads no graph, Review or result: only the account, the repertoires and their numbers', async () => {
    await assignToP(await repertoireOf('c', 'C'));
    const statements = await statementsOf(() => trainingSettings(db, 'p'));
    expect(statements.join('\n')).not.toMatch(
      /"(variations|repertoire_moves|move_variations|reviews|review_results)"/,
    );
    expect(statements.join('\n')).toMatch(/"repertoire_training_settings"/);
  });

  it('stores, reads and clears a repertoire’s own number, and stamps it', async () => {
    await saveTrainingSettings(
      db,
      'p',
      saved([
        [a, 3],
        [b, 0],
      ]),
      NOW,
    );
    expect(await ownNumbers('p')).toEqual(
      new Map([
        [a, 3],
        [b, 0],
      ]),
    );
    await saveTrainingSettings(
      db,
      'p',
      saved([
        [a, null],
        [b, 5],
      ]),
      LATER,
    );
    expect(await ownNumbers('p')).toEqual(
      new Map([
        [a, null],
        [b, 5],
      ]),
    );
    const { rows } = await client.query(
      'select updated_at from repertoire_training_settings',
    );
    expect(rows).toEqual([{ updated_at: LATER }]);
  });

  it('keeps a number the save does not name', async () => {
    await saveTrainingSettings(db, 'p', saved([[a, 3]]), NOW);
    await saveTrainingSettings(db, 'p', saved([[b, 4]]), LATER);
    expect(await ownNumbers('p')).toEqual(
      new Map([
        [a, 3],
        [b, 4],
      ]),
    );
  });

  it('ignores a repertoire the player does not train', async () => {
    const theirs = await repertoireOf('q', 'Q');
    await saveTrainingSettings(db, 'p', saved([[theirs, 4]]), NOW);
    expect(await storedNumbers()).toBe(0);
    expect((await trainingSettings(db, 'p')).settings).toEqual(LIMITS);
  });

  it("reads only the player's own numbers", async () => {
    const theirs = await repertoireOf('q', 'Q');
    await saveTrainingSettings(db, 'q', saved([[theirs, 4]]), NOW);
    await saveTrainingSettings(db, 'p', saved([[a, 2]]), NOW);
    expect(await ownNumbers('p')).toEqual(
      new Map([
        [a, 2],
        [b, null],
      ]),
    );
    expect(await ownNumbers('q')).toEqual(new Map([[theirs, 4]]));
  });

  it('keeps the number of a paused assignment, which the player still trains', async () => {
    const assigned = await repertoireOf('c', 'C');
    await assignToP(assigned);
    await pause(assigned);
    await saveTrainingSettings(db, 'p', saved([[assigned, 4]]), NOW);
    expect((await ownNumbers('p')).get(assigned)).toBe(4);
  });

  it('saves the limits and the numbers together, and neither when a write fails', async () => {
    await saveTrainingSettings(db, 'p', saved([[a, 3]]), NOW);
    // 99 is past the table's check: the numbers' write fails after the limits'.
    const failed = saveTrainingSettings(
      db,
      'p',
      saved(
        [
          [b, 4],
          [a, 99],
        ],
        { ...LIMITS, variationsPerDay: 2 },
      ),
      LATER,
    );
    await expect(failed).rejects.toThrow();
    expect(await trainingSettings(db, 'p')).toEqual({
      settings: LIMITS,
      repertoires: [
        { id: a, name: 'A', side: 'white', paused: false, variationsPerDay: 3 },
        {
          id: b,
          name: 'B',
          side: 'white',
          paused: false,
          variationsPerDay: null,
        },
      ],
    });
    expect(await accountRow('p')).toEqual({ updated_at: NOW });
  });

  it('lists only repertoires the player trains now', async () => {
    const assigned = await repertoireOf('c', 'C');
    const assignmentId = await assignToP(assigned);
    await saveTrainingSettings(db, 'p', saved([[assigned, 4]]), NOW);
    const done = await unassign(db, { coachId: 'c', assignmentId }, NOW);
    expect(done.ok).toBe(true);
    expect([...(await ownNumbers('p')).keys()]).toEqual([a, b]);
  });

  it('leaves out a forked assignment (R-128)', async () => {
    const forked = await repertoireOf('c', 'Atšakotas');
    await assignToP(forked);
    await db
      .insert(assignmentPlayers)
      .values({ playerId: 'p', repertoireId: forked, forkedAt: NOW });
    expect([...(await ownNumbers('p')).keys()]).toEqual([a, b]);
  });
});
