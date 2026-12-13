import type { PositionEvaluation } from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  saveAnalysis,
  savedAnalysis,
  type AnalysisRecord,
} from '../src/game-analyses';
import { addImportedGames, listImportedGames } from '../src/imported-games';
import { accounts, importedGames } from '../src/schema';
import {
  deleteAccount,
  signedUpAccount,
  useTestDatabase,
} from '../src/testing';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-02T10:00:00Z');
const LATER = new Date('2026-12-02T11:00:00Z');

const EVALUATIONS: readonly PositionEvaluation[] = [
  { score: { kind: 'cp', cp: 20 }, best: ['e2e4'] },
  { score: { kind: 'cp', cp: 30 }, best: ['e7e5'] },
];

const RECORD: AnalysisRecord = {
  engine: 'stockfish-19.0.1-lite',
  nodes: 400_000,
  parts: 4,
  evaluations: EVALUATIONS,
};

const SAVE = { record: RECORD, now: NOW, positionCount: 2 };

const game = (n: number): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '*',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played: 'otb',
    timeControl: null,
  },
  fingerprint: `fp-${String(n)}`,
});

/** Stores one game for `playerId` and returns its id. */
async function storedGame(playerId: string, n = 1): Promise<string> {
  await addImportedGames(db, playerId, [game(n)], NOW);
  const { games } = await listImportedGames(
    db,
    playerId,
    {
      side: null,
      outcome: null,
      search: null,
      family: null,
      played: null,
      speed: null,
    },
    { offset: 0, limit: 10 },
  );
  const found = games.find((g) => g.black === `Opp ${String(n)}`);
  if (found === undefined) throw new Error('no game stored');
  return found.id;
}

async function analysisCount(): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    'select count(*)::int as n from game_analyses',
  );
  return rows[0]?.n ?? -1;
}

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db.insert(accounts).values({
      ...signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }),
    });
  }
});

describe('game analyses repository (R-289, R-291)', () => {
  it("saves an analysis of the owner's game and reads it back", async () => {
    const id = await storedGame('p1');
    expect(await saveAnalysis(db, 'p1', id, SAVE)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedAnalysis(db, 'p1', id)).toEqual({
      kind: 'saved',
      analysis: { ...RECORD, analysedAt: NOW },
    });
  });

  it("reads nothing for a game with no analysis, another player's game or a malformed id", async () => {
    const id = await storedGame('p1');
    expect(await savedAnalysis(db, 'p1', id)).toEqual({ kind: 'none' });
    await saveAnalysis(db, 'p1', id, SAVE);
    expect(await savedAnalysis(db, 'p2', id)).toEqual({ kind: 'none' });
    expect(await savedAnalysis(db, 'p1', 'not-a-uuid')).toEqual({
      kind: 'none',
    });
  });

  it('refuses a second save of the same game and keeps the first', async () => {
    const id = await storedGame('p1');
    await saveAnalysis(db, 'p1', id, SAVE);
    expect(
      await saveAnalysis(db, 'p1', id, {
        ...SAVE,
        record: { ...RECORD, nodes: 1 },
        now: LATER,
      }),
    ).toEqual({ ok: false, refusal: { reason: 'analysis.alreadyAnalysed' } });
    expect(await savedAnalysis(db, 'p1', id)).toEqual({
      kind: 'saved',
      analysis: { ...RECORD, analysedAt: NOW },
    });
  });

  it("refuses to save for another player's game, a game not there or a malformed id", async () => {
    const id = await storedGame('p1');
    const missing = { ok: false, refusal: { reason: 'analysis.gameMissing' } };
    expect(await saveAnalysis(db, 'p2', id, SAVE)).toEqual(missing);
    expect(
      await saveAnalysis(db, 'p1', '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4', {
        ...SAVE,
      }),
    ).toEqual(missing);
    expect(await saveAnalysis(db, 'p1', 'nope', SAVE)).toEqual(missing);
    expect(await analysisCount()).toBe(0);
  });

  it('saves one of two saves that race, and refuses the other', async () => {
    const id = await storedGame('p1');
    const answers = await Promise.all([
      saveAnalysis(db, 'p1', id, SAVE),
      saveAnalysis(db, 'p1', id, SAVE),
    ]);
    expect(answers.map((a) => a.ok).toSorted()).toEqual([false, true]);
    expect(await analysisCount()).toBe(1);
  });

  it('replaces a row that no longer parses, and keeps one that reads and fits (R-295)', async () => {
    const id = await storedGame('p1');
    await client.query(
      `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
       values ($1, 'stockfish-19.0.1-lite', 400000, 4, '[{"score":{"kind":"cp"}}]', now())`,
      [id],
    );
    expect(await saveAnalysis(db, 'p1', id, { ...SAVE, now: LATER })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedAnalysis(db, 'p1', id)).toEqual({
      kind: 'saved',
      analysis: { ...RECORD, analysedAt: LATER },
    });
    expect(await saveAnalysis(db, 'p1', id, SAVE)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await analysisCount()).toBe(1);
  });

  it('replaces a row that reads but does not fit a game of this many positions', async () => {
    const id = await storedGame('p1');
    await saveAnalysis(db, 'p1', id, SAVE);
    expect(
      await saveAnalysis(db, 'p1', id, {
        ...SAVE,
        positionCount: 3,
        now: LATER,
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(await analysisCount()).toBe(1);
  });

  it('reads a row that no longer parses as unreadable', async () => {
    const id = await storedGame('p1');
    await client.query(
      `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
       values ($1, 'stockfish-19.0.1-lite', 400000, 4, '[{"score":{"kind":"cp"}}]', now())`,
      [id],
    );
    expect(await savedAnalysis(db, 'p1', id)).toEqual({ kind: 'unreadable' });
  });

  it('goes with its game', async () => {
    const id = await storedGame('p1');
    await saveAnalysis(db, 'p1', id, SAVE);
    await db.delete(importedGames).where(eq(importedGames.id, id));
    expect(await analysisCount()).toBe(0);
  });

  it("goes with the account, keeping another player's", async () => {
    const mine = await storedGame('p1');
    const theirs = await storedGame('p2', 2);
    await saveAnalysis(db, 'p1', mine, SAVE);
    await saveAnalysis(db, 'p2', theirs, SAVE);
    await deleteAccount(db, 'p1');
    const { rows } = await client.query<{ game_id: string }>(
      'select game_id from game_analyses',
    );
    expect(rows).toEqual([{ game_id: theirs }]);
  });
});

describe('game_analyses schema', () => {
  it('refuses evaluations that are not a list', async () => {
    const id = await storedGame('p1');
    await expect(
      client.query(
        `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
         values ($1, 'e', 400000, 4, '{"score":1}', now())`,
        [id],
      ),
    ).rejects.toThrow(/game_analyses_evaluations_check/);
  });

  it('refuses an analysis of a game that is not there', async () => {
    await expect(
      client.query(
        `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
         values ('0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4', 'e', 400000, 4, '[]', now())`,
      ),
    ).rejects.toThrow(/foreign key/);
  });
});
