import { randomUUID } from 'node:crypto';
import { chapterOwnKeys, startReview, type EditOp } from '@mychess/chess';
import type { TrainingResult } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  chaptersStartedBetween,
  editRepertoire,
  loadRepertoire,
  openChapters,
  recordResults,
  reviewsOf,
} from '../src';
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
 * A Black repertoire of two chapters that share no own move: A's are c5
 * and d6, B's are Nf6 and e6.
 */
const GRAPH = graphOf('1. e4 c5 2. Nf3 d6 *\n\n1. d4 Nf6 2. c4 e6 *', 'black');
const [A = '', B = ''] = GRAPH.chapters.map((c) => c.id);
const [C5 = '', D6 = ''] = chapterOwnKeys(GRAPH, A);
const [NF6 = ''] = chapterOwnKeys(GRAPH, B);

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

let rep = '';

/** A learned result of `key`, taught by chapter `chapterId` of `rep`, `hours` before NOW. */
const learned = (
  key: string,
  chapterId: string | undefined,
  hours = 1,
): TrainingResult => ({
  resultId: randomUUID(),
  kind: 'learned',
  moveKey: key,
  repertoireId: rep,
  answeredAt: hoursAgo(hours),
  ...(chapterId === undefined ? {} : { chapterId }),
});

const record = (batch: TrainingResult[], player = 'p') =>
  recordResults(db, player, batch, NOW);

const rowSchema = z.array(
  z.object({
    player_id: z.string(),
    chapter_id: z.string(),
    started_at: z.date(),
    completed_at: z.date().nullable(),
  }),
);

/** Every chapter_learning row, by player then start. */
const rowsOf = async () =>
  rowSchema.parse(
    (
      await client.query(
        `select player_id, chapter_id, started_at, completed_at
         from chapter_learning order by player_id, started_at`,
      )
    ).rows,
  );

/** A Review of `key` for `player`, learned two days before NOW. */
const tracked = (key: string, player = 'p') =>
  writeReview(db, player, startReview(key, hoursAgo(48)), {
    learnedAt: hoursAgo(48),
  });

/** An open row written directly. */
const openRow = (player: string, chapterId: string, startedAt = hoursAgo(5)) =>
  client.query(
    `insert into chapter_learning (player_id, repertoire_id, chapter_id, started_at)
     values ($1, $2, $3, $4)`,
    [player, rep, chapterId, startedAt],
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

/** The op removing own move `san` from chapter `chapterId`. */
async function removal(
  chapterId: string,
  san: string,
  owner: string,
): Promise<EditOp> {
  const move = await moveOf(san, owner);
  return { kind: 'removeMove', chapterId, from: move.from, san };
}

/** The op adding `san` to chapter `chapterId` after the move `after`. */
async function addition(
  chapterId: string,
  after: string,
  san: string,
  owner: string,
): Promise<EditOp> {
  const move = await moveOf(after, owner);
  return { kind: 'addMove', chapterId, from: move.to, san };
}

describe('chapter learning rows (R-269, R-270)', () => {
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

  it('opens the chapter a learned move names, started when the move was learned', async () => {
    const [answer] = await record([learned(C5, A, 2)]);
    expect(answer?.status).toBe('applied');
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        chapter_id: A,
        started_at: hoursAgo(2),
        completed_at: null,
      },
    ]);
  });

  it('writes no second row for a second move of the open chapter', async () => {
    await record([learned(C5, A, 2)]);
    await record([learned(D6, A, 1)]);
    const rows = await rowsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.started_at).toEqual(hoursAgo(2));
  });

  it('starts no other chapter while one is in progress, but records the move', async () => {
    await record([learned(C5, A, 2)]);
    const [answer] = await record([learned(NF6, B, 1)]);
    expect(answer?.status).toBe('applied');
    expect((await reviewsOf(db, 'p')).has(NF6)).toBe(true);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ chapter_id: A, completed_at: null }),
    ]);
  });

  it('completes the chapter in the call that learns its last untracked move, writing no second row', async () => {
    await record([learned(C5, A, 2)]);
    await record([learned(D6, A, 1)]);
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        chapter_id: A,
        started_at: hoursAgo(2),
        completed_at: NOW,
      },
    ]);
    expect(await openChapters(db, 'p')).toEqual(new Map());
  });

  it('opens and completes a chapter learned whole in one batch', async () => {
    await record([learned(D6, A, 1), learned(C5, A, 2)]);
    expect(await rowsOf()).toEqual([
      {
        player_id: 'p',
        chapter_id: A,
        started_at: hoursAgo(2),
        completed_at: NOW,
      },
    ]);
  });

  it('closes an open chapter that reads complete when another starts', async () => {
    await openRow('p', A);
    await tracked(C5);
    await tracked(D6);
    await record([learned(NF6, B, 1)]);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ chapter_id: A, completed_at: NOW }),
      expect.objectContaining({
        chapter_id: B,
        started_at: hoursAgo(1),
        completed_at: null,
      }),
    ]);
  });

  it('starts no chapter for a learned move without one, one the graph lacks, or one that lacks the move', async () => {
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

  it('reads the open chapter by repertoire, open rows only', async () => {
    const other = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Kitas',
      graph: GRAPH,
      now: hoursAgo(72),
    });
    await openRow('p', A);
    await client.query(
      `insert into chapter_learning (player_id, repertoire_id, chapter_id, started_at, completed_at)
       values ('p', $1, $2, $3, $4)`,
      [other, B, hoursAgo(10), hoursAgo(9)],
    );
    expect(await openChapters(db, 'p')).toEqual(new Map([[rep, A]]));
  });

  it('counts the chapters started in [from, to), by repertoire', async () => {
    await seedPlayer(db, 'q', 'q@example.lt');
    await client.query(
      `insert into chapter_learning (player_id, repertoire_id, chapter_id, started_at, completed_at)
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
      await chaptersStartedBetween(db, 'p', hoursAgo(6), hoursAgo(2)),
    ).toEqual(new Map([[rep, 1]]));
    expect(await chaptersStartedBetween(db, 'p', hoursAgo(24), NOW)).toEqual(
      new Map([[rep, 2]]),
    );
    expect(await chaptersStartedBetween(db, 'p', hoursAgo(1), NOW)).toEqual(
      new Map(),
    );
  });

  it('refuses a second open row for the same player and repertoire', async () => {
    await openRow('p', A, hoursAgo(5));
    await expect(openRow('p', B, hoursAgo(4))).rejects.toMatchObject({
      code: '23505',
      constraint: 'chapter_learning_one_open',
    });
    await client.query(
      `update chapter_learning set completed_at = $1 where chapter_id = $2`,
      [hoursAgo(3), A],
    );
    await openRow('p', B, hoursAgo(2));
    expect(await openChapters(db, 'p')).toEqual(new Map([[rep, B]]));
  });

  it("completes an open chapter another repertoire's learn pass tracks whole, so an edit adding moves does not reopen it (R-271)", async () => {
    const other = await newRepertoire(db, {
      ownerId: 'p',
      side: 'black',
      name: 'Sicilian only',
      graph: graphOf('1. e4 c5 2. Nf3 d6 *', 'black'),
      now: hoursAgo(72),
    });
    await record([learned(C5, A, 3)]);
    const otherGraph = must(await loadRepertoire(db, other, 'p')).graph;
    const [otherChapter = ''] = otherGraph.chapters.map((c) => c.id);
    await record([{ ...learned(D6, otherChapter, 2), repertoireId: other }]);
    expect(await openChapters(db, 'p')).toEqual(new Map());
    await edit(await addition(A, 'c5', 'Nc3', 'p'));
    await edit(await addition(A, 'Nc3', 'Nc6', 'p'));
    expect(await openChapters(db, 'p')).toEqual(new Map());
    await record([learned(NF6, B, 1)]);
    expect(await openChapters(db, 'p')).toEqual(new Map([[rep, B]]));
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ chapter_id: A, completed_at: NOW }),
      expect.objectContaining({ chapter_id: otherChapter, completed_at: NOW }),
      expect.objectContaining({ chapter_id: B, completed_at: null }),
    ]);
  });

  it("deletes a chapter's rows with the chapter", async () => {
    await record([learned(C5, A, 2)]);
    await edit({ kind: 'removeChapter', chapterId: A });
    expect(await rowsOf()).toEqual([]);
  });
});

describe('an edit completes a chapter it empties (R-271)', () => {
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

  it("completes a player's open chapter when a coach edit removes its last untracked move, and a later edit adding moves does not reopen it", async () => {
    await record([learned(C5, A, 2)]);
    await edit(await removal(A, 'd6', 'c'), 'c', LATER);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ chapter_id: A, completed_at: LATER }),
    ]);
    await edit(
      await addition(A, 'Nf3', 'Nc6', 'c'),
      'c',
      new Date(LATER.getTime() + HOUR_MS),
    );
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ chapter_id: A, completed_at: LATER }),
    ]);
    expect(await openChapters(db, 'p')).toEqual(new Map());
  });

  it("completes every player's emptied chapter in one statement", async () => {
    await record([learned(C5, A, 2)], 'p');
    await record([learned(C5, A, 2)], 'q');
    const op = await removal(A, 'd6', 'c');
    const statements = await statementsOf(() => edit(op, 'c', LATER));
    expect(
      statements.filter((s) => s.startsWith('update "chapter_learning"')),
    ).toHaveLength(1);
    expect(await rowsOf()).toEqual([
      expect.objectContaining({ player_id: 'p', completed_at: LATER }),
      expect.objectContaining({ player_id: 'q', completed_at: LATER }),
    ]);
  });

  it('leaves open the chapter of a player who still has untracked moves in it', async () => {
    await record([learned(C5, A, 2)], 'p');
    await openRow('q', A);
    await edit(await removal(A, 'd6', 'c'), 'c', LATER);
    expect(await openChapters(db, 'p')).toEqual(new Map());
    expect(await openChapters(db, 'q')).toEqual(new Map([[rep, A]]));
  });

  it('touches no row of another chapter or another repertoire', async () => {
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
      `insert into chapter_learning (player_id, repertoire_id, chapter_id, started_at)
       values ('p', $1, $2, $3)`,
      [own, A, hoursAgo(5)],
    );
    await edit(await removal(B, 'e6', 'c'), 'c', LATER);
    expect(await openChapters(db, 'q')).toEqual(new Map([[rep, B]]));
    expect(await openChapters(db, 'p')).toEqual(new Map([[own, A]]));
  });
});
