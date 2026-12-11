import { randomUUID } from 'node:crypto';
import { variationOwnKeys, startReview, type EditOp } from '@mychess/chess';
import type { TrainingResult } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { editRepertoire, loadRepertoire, recordResults } from '../src';
import {
  variationsStartedBetween,
  openVariations,
} from '../src/training/variation-learning';
import { reviewsOf } from '../src/training/reviews';
import { useTestDatabase } from '../src/testing';
import { seedAssignment } from './support/assignments';
import { seedCoach, seedLink, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { statementsOf } from './support/statements';
import { writeReview } from './support/training';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-01T12:00:00Z');
const LATER = new Date('2026-12-01T13:00:00Z');
const HOUR_MS = 3_600_000;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);

/**
 * A Black repertoire of two variations that share no own move: A's are c5
 * and d6, B's are Nf6 and e6.
 */
const GRAPH = graphOf('1. e4 c5 2. Nf3 d6 *\n\n1. d4 Nf6 2. c4 e6 *', 'black');
const [A = '', B = ''] = GRAPH.variations.map((c) => c.id);
const [C5 = '', D6 = ''] = variationOwnKeys(GRAPH, A);
const [NF6 = ''] = variationOwnKeys(GRAPH, B);

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

let rep = '';

/** A learned result of `key`, taught by variation `variationId` of `rep`, `hours` before NOW. */
const learned = (
  key: string,
  variationId: string | undefined,
  hours = 1,
): TrainingResult => ({
  resultId: randomUUID(),
  kind: 'learned',
  moveKey: key,
  repertoireId: rep,
  answeredAt: hoursAgo(hours),
  ...(variationId === undefined ? {} : { variationId }),
});

const record = (batch: TrainingResult[], player = 'p') =>
  recordResults(db, player, batch, NOW);

const rowSchema = z.array(
  z.object({
    player_id: z.string(),
    variation_id: z.string(),
    started_at: z.date(),
    completed_at: z.date().nullable(),
  }),
);

/** Every variation_learning row, by player then start. */
const rowsOf = async () =>
  rowSchema.parse(
    (
      await client.query(
        `select player_id, variation_id, started_at, completed_at
         from variation_learning order by player_id, started_at`,
      )
    ).rows,
  );

/** A Review of `key` for `player`, learned two days before NOW. */
const tracked = (key: string, player = 'p') =>
  writeReview(db, player, startReview(key, hoursAgo(48)), {
    learnedAt: hoursAgo(48),
  });

/** An open row written directly. */
const openRow = (
  player: string,
  variationId: string,
  startedAt = hoursAgo(5),
) =>
  client.query(
    `insert into variation_learning (player_id, repertoire_id, variation_id, started_at)
     values ($1, $2, $3, $4)`,
    [player, rep, variationId, startedAt],
  );

/** The repertoire's graph as its owner loads it. */
const graphNow = async (owner = 'p') =>
  must(await loadRepertoire(db, rep, owner)).graph;

/** `owner` saves a builder op to `rep` at `now`; throws when refused. */
async function edit(op: EditOp, owner = 'p', now = LATER): Promise<void> {
  const loaded = must(await loadRepertoire(db, rep, owner));
  const saved = await editRepertoire(db, {
    id: rep,
    viewer: { id: owner, entitlement: 'free' },
    expectedVersion: loaded.repertoire.version,
    change: { kind: 'edit', op },
    now,
  });
  if (!saved.ok) throw new Error(saved.refusal.reason);
}

/** The move `san` of the repertoire as `owner` loads it. */
const moveOf = async (san: string, owner: string) =>
  must((await graphNow(owner)).moves.find((m) => m.san === san));

/** The op removing own move `san` from variation `variationId`. */
async function removal(
  variationId: string,
  san: string,
  owner: string,
): Promise<EditOp> {
  const move = await moveOf(san, owner);
  return { kind: 'removeMove', variationId, from: move.from, san };
}

/** The op adding `san` to variation `variationId` after the move `after`. */
async function addition(
  variationId: string,
  after: string,
  san: string,
  owner: string,
): Promise<EditOp> {
  const move = await moveOf(after, owner);
  return { kind: 'addMove', variationId, from: move.to, san };
}

describe('variation learning rows (R-269, R-270)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    rep = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Mano',
      graph: GRAPH,
      now: hoursAgo(72),
    });
  });

  it('opens the variation a learned move names, started when the move was learned', async () => {
    const [answer] = await record([learned(C5, A, 2)]);
    expect(answer?.status).toBe('applied');
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        variation_id: A,
        started_at: hoursAgo(2),
        completed_at: null,
      },
    ]);
  });

  it('writes no second row for a second move of the open variation', async () => {
    await record([learned(C5, A, 2)]);
    await record([learned(D6, A, 1)]);
    const rows = await rowsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.started_at).toEqual(hoursAgo(2));
  });

  it('starts no other variation while one is in progress, but records the move', async () => {
    await record([learned(C5, A, 2)]);
    const [answer] = await record([learned(NF6, B, 1)]);
    expect(answer?.status).toBe('applied');
    expect((await reviewsOf(db, 'p')).has(NF6)).toBe(true);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ variation_id: A, completed_at: null }),
    ]);
  });

  it('completes the variation in the call that learns its last untracked move, writing no second row', async () => {
    await record([learned(C5, A, 2)]);
    await record([learned(D6, A, 1)]);
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        variation_id: A,
        started_at: hoursAgo(2),
        completed_at: NOW,
      },
    ]);
    expect(await openVariations(db, 'p')).toEqual(new Map());
  });

  it('opens and completes a variation learned whole in one batch', async () => {
    await record([learned(D6, A, 1), learned(C5, A, 2)]);
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        variation_id: A,
        started_at: hoursAgo(2),
        completed_at: NOW,
      },
    ]);
  });

  it('closes an open variation that reads complete when another starts', async () => {
    await openRow('p', A);
    await tracked(C5);
    await tracked(D6);
    await record([learned(NF6, B, 1)]);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ variation_id: A, completed_at: NOW }),
      expect.objectContaining({
        variation_id: B,
        started_at: hoursAgo(1),
        completed_at: null,
      }),
    ]);
  });

  it('starts no variation for a learned move without one, one the graph lacks, or one that lacks the move', async () => {
    const answers = await record([
      learned(C5, undefined, 3),
      learned(D6, 'c9', 2),
      learned(NF6, A, 1),
    ]);
    expect(answers.map((a) => a.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);
    expect(await rowsOf()).toEqual([]);
  });

  it('reads the open variation by repertoire, open rows only', async () => {
    const other = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Kitas',
      graph: GRAPH,
      now: hoursAgo(72),
    });
    await openRow('p', A);
    await client.query(
      `insert into variation_learning (player_id, repertoire_id, variation_id, started_at, completed_at)
       values ('p', $1, $2, $3, $4)`,
      [other, B, hoursAgo(10), hoursAgo(9)],
    );
    expect(await openVariations(db, 'p')).toEqual(new Map([[rep, A]]));
  });

  it('counts the variations started in [from, to), by repertoire', async () => {
    await seedPlayer(db, 'q', 'q@example.lt');
    await client.query(
      `insert into variation_learning (player_id, repertoire_id, variation_id, started_at, completed_at)
       values ('p', $1, $2, $3, $4), ('p', $1, $5, $6, null),
              ('p', $1, $2, $7, $8), ('q', $1, $2, $3, null)`,
      [
        rep,
        A,
        hoursAgo(6),
        hoursAgo(5),
        B,
        hoursAgo(2),
        hoursAgo(30),
        hoursAgo(29),
      ],
    );
    expect(
      await variationsStartedBetween(db, 'p', hoursAgo(6), hoursAgo(2)),
    ).toEqual(new Map([[rep, 1]]));
    expect(await variationsStartedBetween(db, 'p', hoursAgo(24), NOW)).toEqual(
      new Map([[rep, 2]]),
    );
    expect(await variationsStartedBetween(db, 'p', hoursAgo(1), NOW)).toEqual(
      new Map(),
    );
  });

  it('refuses a second open row for the same player and repertoire', async () => {
    await openRow('p', A, hoursAgo(5));
    await expect(openRow('p', B, hoursAgo(4))).rejects.toMatchObject({
      code: '23505',
      constraint: 'variation_learning_one_open',
    });
    await client.query(
      `update variation_learning set completed_at = $1 where variation_id = $2`,
      [hoursAgo(3), A],
    );
    await openRow('p', B, hoursAgo(2));
    expect(await openVariations(db, 'p')).toEqual(new Map([[rep, B]]));
  });

  it("completes an open variation another repertoire's learn pass tracks whole, so an edit adding moves does not reopen it (R-271)", async () => {
    const other = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Sicilian only',
      graph: graphOf('1. e4 c5 2. Nf3 d6 *', 'black'),
      now: hoursAgo(72),
    });
    await record([learned(C5, A, 3)]);
    const otherGraph = must(await loadRepertoire(db, other, 'p')).graph;
    const [otherVariation = ''] = otherGraph.variations.map((c) => c.id);
    await record([{ ...learned(D6, otherVariation, 2), repertoireId: other }]);
    expect(await openVariations(db, 'p')).toEqual(new Map());
    await edit(await addition(A, 'c5', 'Nc3', 'p'));
    await edit(await addition(A, 'Nc3', 'Nc6', 'p'));
    expect(await openVariations(db, 'p')).toEqual(new Map());
    await record([learned(NF6, B, 1)]);
    expect(await openVariations(db, 'p')).toEqual(new Map([[rep, B]]));
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ variation_id: A, completed_at: NOW }),
      expect.objectContaining({
        variation_id: otherVariation,
        completed_at: NOW,
      }),
      expect.objectContaining({ variation_id: B, completed_at: null }),
    ]);
  });

  it("deletes a variation's rows with the variation", async () => {
    await record([learned(C5, A, 2)]);
    await edit({ kind: 'removeVariation', variationId: A });
    expect(await rowsOf()).toEqual([]);
  });
});

describe('an edit completes a variation it empties (R-271)', () => {
  beforeEach(async () => {
    await seedCoach(db, 'c', 'c@example.lt');
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
    await seedLink(db, 'c', 'p');
    await seedLink(db, 'c', 'q');
    rep = await newRepertoire(db, {
      ownerId: 'c',
      side: 'black',
      name: 'Treneris',
      graph: GRAPH,
      now: hoursAgo(72),
    });
    for (const playerId of ['p', 'q'])
      await seedAssignment(db, {
        coachId: 'c',
        repertoireId: rep,
        target: { playerId },
        now: hoursAgo(72),
      });
  });

  it("completes a player's open variation when a coach edit removes its last untracked move, and a later edit adding moves does not reopen it", async () => {
    await record([learned(C5, A, 2)]);
    await edit(await removal(A, 'd6', 'c'), 'c', LATER);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ variation_id: A, completed_at: LATER }),
    ]);
    await edit(
      await addition(A, 'Nf3', 'Nc6', 'c'),
      'c',
      new Date(LATER.getTime() + HOUR_MS),
    );
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ variation_id: A, completed_at: LATER }),
    ]);
    expect(await openVariations(db, 'p')).toEqual(new Map());
  });

  it("completes every player's emptied variation in one statement", async () => {
    await record([learned(C5, A, 2)], 'p');
    await record([learned(C5, A, 2)], 'q');
    const op = await removal(A, 'd6', 'c');
    const statements = await statementsOf(() => edit(op, 'c', LATER));
    expect(
      statements.filter((s) => s.startsWith('update "variation_learning"')),
    ).toHaveLength(1);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ player_id: 'p', completed_at: LATER }),
      expect.objectContaining({ player_id: 'q', completed_at: LATER }),
    ]);
  });

  it('leaves open the variation of a player who still has untracked moves in it', async () => {
    await record([learned(C5, A, 2)], 'p');
    await openRow('q', A);
    await edit(await removal(A, 'd6', 'c'), 'c', LATER);
    expect(await openVariations(db, 'p')).toEqual(new Map());
    expect(await openVariations(db, 'q')).toEqual(new Map([[rep, A]]));
  });

  it('touches no row of another variation or another repertoire', async () => {
    const own = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Mano',
      graph: GRAPH,
      now: hoursAgo(72),
    });
    await tracked(C5);
    await tracked(D6);
    await openRow('q', B);
    await client.query(
      `insert into variation_learning (player_id, repertoire_id, variation_id, started_at)
       values ('p', $1, $2, $3)`,
      [own, A, hoursAgo(5)],
    );
    await edit(await removal(B, 'e6', 'c'), 'c', LATER);
    expect(await openVariations(db, 'q')).toEqual(new Map([[rep, B]]));
    expect(await openVariations(db, 'p')).toEqual(new Map([[own, A]]));
  });
});
