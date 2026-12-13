import {
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  type PositionEvaluation,
} from '@mychess/chess';
import { addImportedGames, listImportedGames } from '@mychess/db';
import type { GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveGameAnalysisAction } from '../../src/app/games/[id]/actions';
import { ROUTES } from '../../src/lib/routes';
import { onboarded, useRequestHarness } from './support/harness';
import { outcomeOf, request } from './support/request';

vi.mock('next/headers', async () =>
  (await import('./support/request')).nextHeaders(),
);
vi.mock('next/navigation', async () =>
  (await import('./support/request')).nextNavigation(),
);
vi.mock('../../src/server/db', async () =>
  (await import('./support/request')).serverDb(),
);
vi.mock('../../src/server/auth', async (original) =>
  (await import('./support/request')).serverAuth(original),
);

const { db, sql } = useRequestHarness();

const RUTA = 'ruta@example.lt';
const JONAS = 'jonas@example.lt';
const NOW = new Date('2026-12-02T10:00:00Z');

/** Scholar's mate, as an upload stores it. */
const SCHOLARS_MATE: GameToStore = {
  game: 1,
  players: { white: 'Rūta', black: 'Jonas' },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: '[Event "Club"]\n[White "Rūta"]\n[Black "Jonas"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n',
    white: 'Rūta',
    black: 'Jonas',
    result: '1-0',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played: 'otb',
    timeControl: null,
  },
  fingerprint: 'scholars-mate',
};

const cp = (value: number, best: string[]): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});

/** What a browser sends for it: one evaluation per position, each line legal. */
const ANALYSIS: readonly PositionEvaluation[] = [
  cp(20, ['e2e4']),
  cp(30, ['e7e5']),
  cp(25, ['d1h5']),
  cp(0, ['b8c6']),
  cp(10, ['f1c4']),
  cp(10, ['g7g6', 'h5f3']),
  { score: { kind: 'mate', moves: 1 }, best: ['h5f7'] },
  { score: { kind: 'won', winner: 'white' }, best: [] },
];

/** Stores the game for `email` and returns its id. */
async function storedGame(email: string): Promise<string> {
  const playerId = await sql.accountId(email);
  await addImportedGames(db, playerId, [SCHOLARS_MATE], NOW);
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
    { offset: 0, limit: 1 },
  );
  const [game] = games;
  if (game === undefined) throw new Error('no game stored');
  return game.id;
}

const savedRows = (): Promise<unknown[]> =>
  sql.rows(
    'select engine, nodes, parts, jsonb_array_length(evaluations) as positions from game_analyses',
  );

beforeEach(() => {
  // The use case logs each refusal by its reason; keep the run quiet.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('saveGameAnalysisAction (R-289, R-291)', () => {
  it("saves a finished analysis of the player's game with the server's engine, budget and parts", async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedRows()).toEqual([
      {
        engine: 'stockfish-19.0.1-lite',
        nodes: ENGINE_NODES_PER_POSITION,
        parts: ENGINE_PARTS,
        positions: 8,
      },
    ]);
  });

  it('refuses a second save of the same game and keeps the first', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    await saveGameAnalysisAction(id, ANALYSIS);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    // Refused before the body is read: even one that would not parse.
    expect(await outcomeOf(saveGameAnalysisAction(id, 'garbage'))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await savedRows()).toHaveLength(1);
  });

  it('saves over a stored analysis that no longer reads, once, and keeps the new one (R-295)', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    await sql.rows(
      `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
       values ($1, 'stockfish-19.0.1-lite', 400000, 4, '[{"score":{"kind":"cp"}}]', now())`,
      [id],
    );
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedRows()).toEqual([
      {
        engine: 'stockfish-19.0.1-lite',
        nodes: ENGINE_NODES_PER_POSITION,
        parts: ENGINE_PARTS,
        positions: 8,
      },
    ]);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
  });

  it('refuses an analysis that does not fit the game, saving nothing', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(
      await outcomeOf(saveGameAnalysisAction(id, ANALYSIS.slice(0, 7))),
    ).toEqual({ ok: false, refusal: { reason: 'analysis.wrongCount' } });
    const blackWon = ANALYSIS.map((e, ply) =>
      ply === 7 ? { score: { kind: 'won', winner: 'black' }, best: [] } : e,
    );
    expect(await outcomeOf(saveGameAnalysisAction(id, blackWon))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.notAsOnBoard', ply: 7 },
    });
    expect(await outcomeOf(saveGameAnalysisAction(id, 'all good'))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.malformed' },
    });
    expect(await savedRows()).toEqual([]);
  });

  it("is a 404 for another player's game, saving nothing", async () => {
    await onboarded(JONAS, 'Jonas');
    const id = await storedGame(JONAS);
    request.cookie = await onboarded(RUTA, 'Rūta');
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      notFound: true,
    });
    expect(await savedRows()).toEqual([]);
  });

  it('saves nothing for a signed-out request', async () => {
    await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      redirectedTo: ROUTES.signIn,
    });
    expect(await savedRows()).toEqual([]);
  });
});

describe('saveGameAnalysisAction rate limit (R-293)', () => {
  /** Ten refused attempts by the signed-in account, each counted. */
  async function tenRefusedAttempts(id: string): Promise<void> {
    for (let i = 0; i < 10; i += 1) {
      expect(await outcomeOf(saveGameAnalysisAction(id, 'garbage'))).toEqual({
        ok: false,
        refusal: { reason: 'analysis.malformed' },
      });
    }
  }

  it('refuses the eleventh attempt in a minute without checking it, saving nothing', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    await tenRefusedAttempts(id);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
    expect(await savedRows()).toEqual([]);
  });

  it("counts an attempt on someone else's game, before the game is looked up", async () => {
    await onboarded(JONAS, 'Jonas');
    const jonasGame = await storedGame(JONAS);
    request.cookie = await onboarded(RUTA, 'Rūta');
    for (let i = 0; i < 10; i += 1) {
      expect(
        await outcomeOf(saveGameAnalysisAction(jonasGame, ANALYSIS)),
      ).toEqual({ notFound: true });
    }
    expect(
      await outcomeOf(saveGameAnalysisAction(jonasGame, ANALYSIS)),
    ).toEqual({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
  });

  it("counts each account's attempts apart", async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    await tenRefusedAttempts(await storedGame(RUTA));
    request.cookie = await onboarded(JONAS, 'Jonas');
    const jonasGame = await storedGame(JONAS);
    expect(
      await outcomeOf(saveGameAnalysisAction(jonasGame, ANALYSIS)),
    ).toEqual({ ok: true, value: undefined });
    expect(await savedRows()).toHaveLength(1);
  });
});
