// @vitest-environment node
import {
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  gamePositions,
  SAVED_ANALYSIS_MAX_PLIES,
  type PositionEvaluation,
} from '@mychess/chess';
import {
  ANALYSIS_SAVE_RATE_LIMIT,
  analysisSaveRateKey,
  type Account,
} from '@mychess/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import { isMessageKey } from '../i18n/message-key';
import {
  countAnalysisSave,
  myGameAnalysis,
  saveMyGameAnalysis,
  type SaveGameAnalysisRefusal,
} from './game-analysis';

const DB = { name: 'the db' };
const NOW = new Date('2026-12-02T10:00:00Z');
const ID = '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4';
const ENGINE = 'stockfish-19.0.1-lite';

const db = vi.hoisted(() => ({
  read: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  save: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  count: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@mychess/db', () => ({
  savedAnalysis: db.read,
  saveAnalysis: db.save,
  countRateLimited: db.count,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

const ACCOUNT: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

// 1. e4 e5: three positions, each with a legal best line.
const GAME = { id: ID, positions: gamePositions(['e4', 'e5']) };
const EVALUATIONS: PositionEvaluation[] = [
  { score: { kind: 'cp', cp: 20 }, best: ['e2e4'] },
  { score: { kind: 'cp', cp: 30 }, best: ['g8f6'] },
  { score: { kind: 'cp', cp: 25 }, best: ['g1f3'] },
];

const savedRow = (evaluations: readonly PositionEvaluation[]) => ({
  kind: 'saved',
  analysis: {
    engine: ENGINE,
    nodes: 400_000,
    parts: 4,
    evaluations,
    analysedAt: NOW,
  },
});

beforeEach(() => {
  db.read.mockReset().mockResolvedValue({ kind: 'none' });
  db.save.mockReset().mockResolvedValue({ ok: true, value: undefined });
  db.count.mockReset().mockResolvedValue({ ok: true, value: undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('myGameAnalysis (R-289)', () => {
  it("gives the game's saved evaluations, read for the session account", async () => {
    db.read.mockResolvedValue(savedRow(EVALUATIONS));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toEqual(EVALUATIONS);
    expect(db.read).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID);
  });

  it('gives nothing for a game with no saved analysis, and logs nothing', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    db.read.mockResolvedValue({ kind: 'none' });
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  it('treats a row that no longer parses as none, logging its kind only', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    db.read.mockResolvedValue({ kind: 'unreadable' });
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'game analysis: a saved analysis does not parse',
    );
  });

  it('treats a saved analysis of another length than its game as none, logging the kind only', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    db.read.mockResolvedValue(savedRow(EVALUATIONS.slice(0, 2)));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'game analysis: a saved analysis does not fit its game',
      'analysis.wrongCount',
    );
  });

  it('treats a saved analysis with a score out of bounds as none, logging the reason only', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const outOfBounds = EVALUATIONS.map((e, ply) =>
      ply === 1 ? { ...e, score: { kind: 'cp', cp: 200_000 } as const } : e,
    );
    db.read.mockResolvedValue(savedRow(outOfBounds));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'game analysis: a saved analysis does not fit its game',
      'analysis.scoreOutOfRange',
    );
  });

  it('never replays the board on a read: an illegal best line of the right length is shown', async () => {
    // Only the save replays the board (security review: a page view must
    // not cost up to a second); a row was checked when it was saved.
    const illegal = EVALUATIONS.map((e) => ({ ...e, best: ['a1a8'] }));
    db.read.mockResolvedValue(savedRow(illegal));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toEqual(illegal);
  });
});

describe('countAnalysisSave (R-293)', () => {
  it("counts the attempt on the account's own analysis-save counter", async () => {
    expect(await countAnalysisSave(ACCOUNT, NOW)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(db.count).toHaveBeenCalledExactlyOnceWith(
      DB,
      analysisSaveRateKey('rokas'),
      ANALYSIS_SAVE_RATE_LIMIT,
      NOW,
    );
  });

  it('answers tooManySaves over the limit', async () => {
    db.count.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
    expect(await countAnalysisSave(ACCOUNT, NOW)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.tooManySaves', limit: 10 },
    });
  });
});

describe('saveMyGameAnalysis (R-291)', () => {
  /** What console.error was given, call by call. */
  const errors: unknown[][] = [];

  beforeEach(() => {
    errors.length = 0;
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
  });

  const submit = (evaluations: unknown) =>
    saveMyGameAnalysis(ACCOUNT, {
      game: GAME,
      evaluations,
      engine: ENGINE,
      now: NOW,
    });

  it('saves a well-formed analysis with the engine, its budget and its parts', async () => {
    expect(await submit(EVALUATIONS)).toEqual({ ok: true, value: undefined });
    expect(db.save).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID, {
      record: {
        engine: ENGINE,
        nodes: ENGINE_NODES_PER_POSITION,
        parts: ENGINE_PARTS,
        evaluations: EVALUATIONS,
      },
      now: NOW,
      positionCount: GAME.positions.length,
    });
  });

  it.each([
    ['nothing', null],
    ['text', 'analysis'],
    [
      'centipawns as text',
      [
        ...EVALUATIONS.slice(0, 2),
        { score: { kind: 'cp', cp: '20' }, best: [] },
      ],
    ],
    [
      'a field too many',
      [
        ...EVALUATIONS.slice(0, 2),
        { score: { kind: 'cp', cp: 0 }, best: [], depth: 9 },
      ],
    ],
    [
      'a best line longer than BEST_LINE_MAX',
      [
        ...EVALUATIONS.slice(0, 2),
        {
          score: { kind: 'cp', cp: 0 },
          best: Array.from({ length: 7 }, () => 'g1f3'),
        },
      ],
    ],
  ])('refuses %s as malformed, saving nothing', async (_, input) => {
    expect(await submit(input)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.malformed' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('refuses an analysis that does not fit the game, saving nothing', async () => {
    expect(await submit(EVALUATIONS.slice(0, 2))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.wrongCount' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('refuses a list of another length before it parses one entry', async () => {
    expect(await submit(['junk', 'junk'])).toEqual({
      ok: false,
      refusal: { reason: 'analysis.wrongCount' },
    });
    expect(await submit(['junk', 'junk', 'junk'])).toEqual({
      ok: false,
      refusal: { reason: 'analysis.malformed' },
    });
  });

  it('refuses any list for a game over the cap, before it parses one entry (R-292)', async () => {
    const start = GAME.positions[0];
    if (start === undefined) throw new Error('no start position');
    const positions = Array.from(
      { length: SAVED_ANALYSIS_MAX_PLIES + 2 },
      () => start,
    );
    const junk = positions.map(() => 'junk');
    expect(
      await saveMyGameAnalysis(ACCOUNT, {
        game: { id: ID, positions },
        evaluations: junk,
        engine: ENGINE,
        now: NOW,
      }),
    ).toEqual({ ok: false, refusal: { reason: 'analysis.tooLong' } });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('refuses a game already analysed before it reads the body, saving nothing', async () => {
    db.read.mockResolvedValue({
      kind: 'saved',
      analysis: { evaluations: EVALUATIONS },
    });
    // An illegal line would be refused by the check: it never runs.
    const illegal = EVALUATIONS.map((e) => ({ ...e, best: ['a1a8'] }));
    expect(await submit(illegal)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(db.read).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID);
    expect(db.save).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it('saves over a saved analysis that does not read, telling the store how many positions fit (R-295)', async () => {
    db.read.mockResolvedValue({ kind: 'unreadable' });
    expect(await submit(EVALUATIONS)).toEqual({ ok: true, value: undefined });
    expect(db.save).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      ID,
      expect.objectContaining({ positionCount: GAME.positions.length }),
    );
  });

  it('refuses a best line that is illegal on the board, saving nothing', async () => {
    const illegal = EVALUATIONS.map((e, ply) =>
      ply === 1 ? { ...e, best: ['a1a8'] } : e,
    );
    expect(await submit(illegal)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.bestIllegal', ply: 1 },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('logs a refusal by its reason only, never the evaluations', async () => {
    await submit(EVALUATIONS.slice(0, 2));
    await submit('analysis');
    expect(errors).toEqual([
      ['game analysis: a submitted analysis is refused', 'analysis.wrongCount'],
      ['game analysis: a submitted analysis is refused', 'analysis.malformed'],
    ]);
  });

  it('logs nothing for an analysis it saves', async () => {
    await submit(EVALUATIONS);
    expect(errors).toEqual([]);
  });

  it("answers the store's refusal", async () => {
    db.save.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await submit(EVALUATIONS)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
  });

  it('refuses only with message-catalogue keys', () => {
    const reasons = {
      'analysis.malformed': true,
      'analysis.tooManySaves': true,
      'analysis.tooLong': true,
      'analysis.wrongCount': true,
      'analysis.scoreOutOfRange': true,
      'analysis.bestTooLong': true,
      'analysis.bestIllegal': true,
      'analysis.notAsOnBoard': true,
      'analysis.alreadyAnalysed': true,
      'analysis.gameMissing': true,
    } satisfies Record<SaveGameAnalysisRefusal['reason'], true>;
    const unknown = Object.keys(reasons).filter(
      (reason) => !isMessageKey(MESSAGES, reason),
    );
    expect(unknown).toEqual([]);
  });
});
