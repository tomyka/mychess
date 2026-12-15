import { allowanceOf, startReview, type ReviewState } from '@mychess/chess';
import { DEFAULT_TRAINING_SETTINGS, type GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  addImportedGames,
  assign,
  pauseAssignment,
  saveTrainingSettings,
  syncGameTraining,
  trainingSnapshot,
  unassign,
} from '../src';
import { useTestDatabase } from '../src/testing';
import { seedCoach, seedGroup, seedLink, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { countStatements } from './support/statements';
import { keysOf, writeReview } from './support/training';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-10-23T08:00:00Z');
const HOUR_MS = 3_600_000;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);

const QUEENS = graphOf('1. d4 d5 2. Bf4 Nf6 *');
const KINGS = graphOf('1. e4 e5 2. Nf3 Nc6 *');
const [D4 = '', BF4 = ''] = keysOf(QUEENS);
const [E4 = '', NF3 = ''] = keysOf(KINGS);
const ALL = { kind: 'all' } as const;

const fromOf = (key: string) => key.split('|')[0] ?? '';

/** A game White ('p') played three days ago: 2. c4 where Queens plays 2. Bf4. */
function mistakeGame(): GameToStore {
  const pgn = [
    '[White "P"]',
    '[Black "Opp"]',
    '[UTCDate "2026.10.20"]',
    '[UTCTime "10:00:00"]',
    '',
    '1. d4 d5 2. c4 e6 *',
  ].join('\n');
  return {
    game: 1,
    players: { white: 'P', black: 'Opp' },
    value: {
      source: 'pgn',
      sourceGameId: null,
      pgn,
      white: 'P',
      black: 'Opp',
      result: '*',
      playedOn: '2026-10-20',
      event: 'Club',
      eco: null,
      opening: null,
      side: 'white',
      played: 'otb',
      timeControl: null,
    },
    fingerprint: 'fp-1',
  };
}

const repertoireOf = (ownerId: string, name: string, pgn = QUEENS) =>
  newRepertoire(db, { ownerId, side: 'white', name, graph: pgn, now: NOW });

async function assignToP(repertoireId: string): Promise<void> {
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
}

/** Unassigns one assignment of the repertoire, whichever target it has. */
async function unassignOne(repertoireId: string): Promise<void> {
  const { rows } = await client.query(
    'select id from assignments where repertoire_id = $1',
    [repertoireId],
  );
  const [row] = z.array(z.object({ id: z.string() })).parse(rows);
  const done = await unassign(
    db,
    { coachId: 'c', assignmentId: row?.id ?? '' },
    NOW,
  );
  expect(done.ok).toBe(true);
}

/** A Review of `key` for p, learned `hours` before NOW. */
async function learned(key: string, hours = 48): Promise<ReviewState> {
  const review = startReview(key, hoursAgo(hours));
  await writeReview(db, 'p', review, { learnedAt: hoursAgo(hours) });
  return review;
}

const snapshotKeys = async (scope: Parameters<typeof trainingSnapshot>[2]) => {
  const snapshot = await trainingSnapshot(db, 'p', scope, NOW);
  return snapshot && [...snapshot.reviews.keys()].sort();
};

describe('trainingSnapshot', () => {
  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedLink(db, 'c', 'p');
  });

  it('carries the entries, held reviews, tracked set and settings', async () => {
    const own = await repertoireOf('p', 'Mano');
    const d4 = await learned(D4);
    await writeReview(db, 'p', startReview(BF4, hoursAgo(30)), {
      skippedAt: hoursAgo(30),
    });
    const settings = {
      reviewBudget: 30,
      breakEvery: 15,
      learningHold: null,
      variationsPerDay: 3,
      learnArrows: false,
    };
    await saveTrainingSettings(
      db,
      'p',
      { ...settings, ownVariationsPerDay: new Map() },
      NOW,
    );
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot).toMatchObject({
      entries: [{ kind: 'own', name: 'Mano', repertoire: { id: own } }],
      tracked: new Set([D4, BF4]),
      // The player's default of 3, no own number, nothing started.
      allowance: allowanceOf({ variationsPerDay: 3 }),
      openVariations: new Map(),
      settings: {
        reviewBudget: 30,
        breakEvery: 15,
        learningHold: null,
        learnArrows: false,
      },
      reviewedToday: 0,
    });
    // Variations a day is the Allowance's alone.
    expect(snapshot?.settings).not.toHaveProperty('variationsPerDay');
    expect(snapshot?.reviews.get(D4)).toEqual(d4);
  });

  it('carries what the player’s games say of the moves of its entries (R-315)', async () => {
    const queens = await repertoireOf('p', 'Mano');
    const kings = await repertoireOf('p', 'Karaliaus', KINGS);
    await addImportedGames(db, 'p', [mistakeGame()], NOW);
    await syncGameTraining(db, 'p', NOW);
    const all = await trainingSnapshot(db, 'p', ALL, NOW);
    expect([...(all?.priority.mistakes.keys() ?? [])]).toEqual([BF4]);
    expect([...(all?.priority.frequency.keys() ?? [])].sort()).toEqual(
      [fromOf(D4), fromOf(BF4)].sort(),
    );
    const scoped = (repertoireId: string) =>
      trainingSnapshot(db, 'p', { kind: 'repertoire', repertoireId }, NOW);
    expect((await scoped(queens))?.priority.mistakes.get(BF4)).toBeGreaterThan(
      0,
    );
    // The Kings' only position the game reached is the start.
    const other = await scoped(kings);
    expect(other?.priority.mistakes.size).toBe(0);
    expect([...(other?.priority.frequency.keys() ?? [])]).toEqual([fromOf(E4)]);
  });

  it('carries no others for every repertoire: the entries hold them all', async () => {
    await repertoireOf('p', 'Mano');
    await assignToP(await repertoireOf('c', 'Trenerio', KINGS));
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot?.entries).toHaveLength(2);
    expect(snapshot?.others).toEqual([]);
  });

  it('leaves out the reviews of a key no training repertoire holds: dormant (R-44)', async () => {
    await repertoireOf('p', 'Mano');
    await learned(D4);
    await learned(E4);
    expect(await snapshotKeys(ALL)).toEqual([D4]);
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot?.tracked).toEqual(new Set([D4]));
  });

  it('brings dormant reviews back when the repertoire is assigned again', async () => {
    const kings = await repertoireOf('c', 'Trenerio', KINGS);
    await assignToP(kings);
    await learned(E4);
    await unassignOne(kings);
    expect(await snapshotKeys(ALL)).toEqual([]);
    await assignToP(kings);
    expect(await snapshotKeys(ALL)).toEqual([E4]);
  });

  it('keeps a paused assignment, inactive, and its reviews (R-46)', async () => {
    const kings = await repertoireOf('c', 'Trenerio', KINGS);
    await assignToP(kings);
    await learned(E4);
    const paused = await pauseAssignment(
      db,
      { playerId: 'p', repertoireId: kings, paused: true },
      NOW,
    );
    expect(paused.ok).toBe(true);
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot?.entries).toMatchObject([
      { repertoire: { id: kings, paused: true } },
    ]);
    expect([...(snapshot?.reviews.keys() ?? [])]).toEqual([E4]);
  });

  it('carries no reviews or tracked keys before the player learns a move', async () => {
    await repertoireOf('p', 'Mano');
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot?.reviews).toEqual(new Map());
    expect(snapshot?.tracked).toEqual(new Set());
  });

  it('names the held keys that entered by "I know this" (R-151)', async () => {
    await repertoireOf('p', 'Mano');
    await learned(D4);
    await writeReview(db, 'p', startReview(BF4, hoursAgo(2)), {
      skippedAt: hoursAgo(2),
    });
    // Not held: no repertoire of p holds 1. e4.
    await writeReview(db, 'p', startReview(E4, hoursAgo(2)), {
      skippedAt: hoursAgo(2),
    });
    const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
    expect(snapshot && [...snapshot.skippedLearnPass]).toEqual([BF4]);
  });

  describe('scoped to one repertoire', () => {
    it('carries only that entry, yet every held review (no shared move goes dormant)', async () => {
      const own = await repertoireOf('p', 'Mano');
      const kings = await repertoireOf('c', 'Trenerio', KINGS);
      await assignToP(kings);
      const d4 = await learned(D4, 10);
      const nf3 = await learned(NF3, 60);
      const snapshot = await trainingSnapshot(
        db,
        'p',
        { kind: 'repertoire', repertoireId: own },
        NOW,
      );
      expect(snapshot?.entries.map((e) => e.repertoire.id)).toEqual([own]);
      expect([...(snapshot?.reviews.keys() ?? [])].sort()).toEqual(
        [D4, NF3].sort(),
      );
      expect(snapshot?.reviews.get(D4)).toEqual(d4);
      expect(snapshot?.reviews.get(NF3)).toEqual(nf3);
    });

    it('carries every other training repertoire, paused included, for the two answers notice (S6 decision 6)', async () => {
      const own = await repertoireOf('p', 'Mano');
      const kings = await repertoireOf('c', 'Trenerio', KINGS);
      const london = await repertoireOf('c', 'Londonas', QUEENS);
      await assignToP(kings);
      await assignToP(london);
      const paused = await pauseAssignment(
        db,
        { playerId: 'p', repertoireId: kings, paused: true },
        NOW,
      );
      expect(paused.ok).toBe(true);
      const snapshot = await trainingSnapshot(
        db,
        'p',
        { kind: 'repertoire', repertoireId: own },
        NOW,
      );
      expect(
        snapshot?.others.toSorted((a, b) => a.name.localeCompare(b.name)),
      ).toEqual([
        { id: london, name: 'Londonas', side: 'white', graph: QUEENS },
        { id: kings, name: 'Trenerio', side: 'white', graph: KINGS },
      ]);
    });

    it("gives undefined for another player's repertoire", async () => {
      await seedPlayer(db, 'q', 'q@example.lt');
      const theirs = await repertoireOf('q', 'Kito');
      await repertoireOf('p', 'Mano');
      expect(
        await trainingSnapshot(
          db,
          'p',
          { kind: 'repertoire', repertoireId: theirs },
          NOW,
        ),
      ).toBeUndefined();
    });

    it('gives undefined for an id that is not a uuid, without a query', async () => {
      let snapshot: unknown = 'unset';
      const statements = await countStatements(async () => {
        snapshot = await trainingSnapshot(
          db,
          'p',
          { kind: 'repertoire', repertoireId: 'not-a-uuid' },
          NOW,
        );
      });
      expect(snapshot).toBeUndefined();
      expect(statements).toBe(0);
    });
  });

  describe("a coach's teaching material (R-230)", () => {
    const coachSnapshot = (scope: Parameters<typeof trainingSnapshot>[2]) =>
      trainingSnapshot(db, 'c', scope, NOW);

    async function assignToGroup(repertoireId: string): Promise<void> {
      const groupId = await seedGroup(db, 'c', 'Šeštadienio grupė');
      const done = await assign(
        db,
        {
          coachId: 'c',
          repertoireId,
          target: { kind: 'group', groupId },
          deadline: null,
        },
        NOW,
      );
      expect(done.ok).toBe(true);
    }

    it('leaves an own repertoire assigned to a group, even an empty one, out of every-repertoire entries but keeps it in others', async () => {
      const taught = await repertoireOf('c', 'Mokomasis', KINGS);
      const own = await repertoireOf('c', 'Savas');
      await assignToGroup(taught);
      const snapshot = await coachSnapshot(ALL);
      expect(snapshot?.entries.map((e) => e.repertoire.id)).toEqual([own]);
      expect(snapshot?.others).toEqual([
        { id: taught, name: 'Mokomasis', side: 'white', graph: KINGS },
      ]);
    });

    it('leaves out an own repertoire assigned to a player', async () => {
      const taught = await repertoireOf('c', 'Mokomasis', KINGS);
      await assignToP(taught);
      const snapshot = await coachSnapshot(ALL);
      expect(snapshot?.entries).toEqual([]);
      expect(snapshot?.others.map((o) => o.id)).toEqual([taught]);
    });

    it('keeps the reviews of its keys held, so none goes dormant', async () => {
      const taught = await repertoireOf('c', 'Mokomasis', KINGS);
      await assignToGroup(taught);
      const e4 = startReview(E4, hoursAgo(48));
      await writeReview(db, 'c', e4, { learnedAt: hoursAgo(48) });
      const snapshot = await coachSnapshot(ALL);
      expect(snapshot?.reviews).toEqual(new Map([[E4, e4]]));
    });

    it('still gives it scoped to it, so Train here works', async () => {
      const taught = await repertoireOf('c', 'Mokomasis', KINGS);
      await assignToGroup(taught);
      const snapshot = await coachSnapshot({
        kind: 'repertoire',
        repertoireId: taught,
      });
      expect(snapshot?.entries).toMatchObject([
        { kind: 'own', repertoire: { id: taught } },
      ]);
    });

    it('brings it back to every repertoire once it is unassigned from everyone', async () => {
      const taught = await repertoireOf('c', 'Mokomasis', KINGS);
      await assignToGroup(taught);
      await assignToP(taught);
      await unassignOne(taught);
      expect(
        (await coachSnapshot(ALL))?.entries.map((e) => e.repertoire.id),
      ).toEqual([]);
      await unassignOne(taught);
      const snapshot = await coachSnapshot(ALL);
      expect(snapshot?.entries.map((e) => e.repertoire.id)).toEqual([taught]);
      expect(snapshot?.others).toEqual([]);
    });
  });

  describe('startedToday and openVariations (R-269, R-270)', () => {
    /** A variation_learning row of `player`, started at `startedAt`, completed at `completedAt`. */
    const variationRow = (
      player: string,
      repertoireId: string,
      startedAt: Date,
      completedAt: Date | null = null,
    ) =>
      client.query(
        `insert into variation_learning (player_id, repertoire_id, variation_id, started_at, completed_at)
         values ($1, $2, 'c1', $3, $4)`,
        [player, repertoireId, startedAt, completedAt],
      );

    it("counts the variations started in the player's Vilnius day: 21:30Z the evening before is today, 20:59Z is not", async () => {
      const own = await repertoireOf('p', 'Mano');
      await variationRow(
        'p',
        own,
        new Date('2026-10-22T20:59:00Z'),
        new Date('2026-10-22T21:00:00Z'),
      );
      await variationRow('p', own, new Date('2026-10-22T21:30:00Z'));
      const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
      expect(snapshot?.allowance.startedToday).toEqual(new Map([[own, 1]]));
    });

    it("carries the player's open variations of every repertoire, in a scoped snapshot too", async () => {
      await seedPlayer(db, 'q', 'q@example.lt');
      const own = await repertoireOf('p', 'Mano');
      const kings = await repertoireOf('c', 'Trenerio', KINGS);
      await assignToP(kings);
      await variationRow('p', own, hoursAgo(30), hoursAgo(29));
      await variationRow('p', kings, hoursAgo(1));
      await variationRow('q', own, hoursAgo(1));
      const snapshot = await trainingSnapshot(
        db,
        'p',
        { kind: 'repertoire', repertoireId: own },
        NOW,
      );
      expect(snapshot?.openVariations).toEqual(new Map([[kings, 'c1']]));
      expect(snapshot?.allowance.startedToday).toEqual(new Map([[kings, 1]]));
    });
  });

  describe('the Allowance’s own variations a day (R-238, R-269)', () => {
    it('carries the numbers the player set for the repertoires they train', async () => {
      const own = await repertoireOf('p', 'Mano');
      const kings = await repertoireOf('c', 'Trenerio', KINGS);
      const other = await repertoireOf('p', 'Kitas');
      await assignToP(kings);
      await saveTrainingSettings(
        db,
        'p',
        {
          ...DEFAULT_TRAINING_SETTINGS,
          ownVariationsPerDay: new Map([
            [own, 0],
            [kings, 4],
          ]),
        },
        NOW,
      );
      const snapshot = await trainingSnapshot(db, 'p', ALL, NOW);
      expect(snapshot?.allowance.ownVariationsPerDay).toEqual(
        new Map([
          [own, 0],
          [kings, 4],
        ]),
      );
      expect(snapshot?.allowance.ownVariationsPerDay.has(other)).toBe(false);
      expect(snapshot?.allowance.variationsPerDay).toBe(
        DEFAULT_TRAINING_SETTINGS.variationsPerDay,
      );
    });
  });
});
