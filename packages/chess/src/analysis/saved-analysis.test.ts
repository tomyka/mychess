import { describe, expect, it } from 'vitest';
import { gamePositions } from '../pgn/game-positions';
import type { PositionEvaluation } from './game-analysis';
import {
  BEST_LINE_MAX,
  checkSavedAnalysis,
  checkSavedAnalysisCount,
  checkSavedAnalysisShape,
  positionEvaluationsSchema,
  SAVED_ANALYSIS_MAX_PLIES,
} from './saved-analysis';

// 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#: eight positions, the last mate.
const FENS = gamePositions([
  'e4',
  'e5',
  'Qh5',
  'Nc6',
  'Bc4',
  'Nf6',
  'Qxf7#',
]).map((p) => p.fen);

const cp = (value: number, best: string[]): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});

/** What a browser sends for the game: every best line legal. */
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

/** ANALYSIS with the evaluation at `ply` replaced. */
const withAt = (
  ply: number,
  evaluation: PositionEvaluation,
): PositionEvaluation[] => ANALYSIS.map((e, i) => (i === ply ? evaluation : e));

const reasonOf = (
  evaluations: readonly PositionEvaluation[],
  fens: readonly string[] = FENS,
): unknown => {
  const result = checkSavedAnalysis(fens, evaluations);
  return result.ok ? 'ok' : result.refusal;
};

/** Both king's knights out (g1-f3, g8-f6) and back again, `moves` long. */
const shuffle = (moves: number): string[] =>
  Array.from(
    { length: moves },
    (_, i) => ['g1f3', 'g8f6', 'f3g1', 'f6g8'][i % 4] ?? '',
  );

describe('checkSavedAnalysis (R-291)', () => {
  it('accepts one well-formed evaluation per position', () => {
    expect(checkSavedAnalysis(FENS, ANALYSIS)).toEqual({
      ok: true,
      value: ANALYSIS,
    });
  });

  it('refuses fewer or more evaluations than positions', () => {
    expect(reasonOf(ANALYSIS.slice(0, 7))).toEqual({
      reason: 'analysis.wrongCount',
    });
    expect(reasonOf([...ANALYSIS, cp(0, [])])).toEqual({
      reason: 'analysis.wrongCount',
    });
    expect(reasonOf([], [])).toEqual({ reason: 'analysis.wrongCount' });
  });

  it('keeps centipawns within 100,000 either way, whole', () => {
    expect(reasonOf(withAt(0, cp(100_000, ['e2e4'])))).toBe('ok');
    expect(reasonOf(withAt(0, cp(-100_000, ['e2e4'])))).toBe('ok');
    for (const value of [100_001, -100_001, 1.5])
      expect(reasonOf(withAt(0, cp(value, ['e2e4'])))).toEqual({
        reason: 'analysis.scoreOutOfRange',
        ply: 0,
      });
  });

  it('keeps a mate within 1 to 500 moves either way', () => {
    const mate = (moves: number): PositionEvaluation => ({
      score: { kind: 'mate', moves },
      best: ['h5f7'],
    });
    expect(reasonOf(withAt(6, mate(500)))).toBe('ok');
    expect(reasonOf(withAt(6, mate(-500)))).toBe('ok');
    for (const moves of [0, 501, -501, 2.5])
      expect(reasonOf(withAt(6, mate(moves)))).toEqual({
        reason: 'analysis.scoreOutOfRange',
        ply: 6,
      });
  });

  it('takes no won and no empty line for a position still in play', () => {
    expect(
      reasonOf(
        withAt(3, { score: { kind: 'won', winner: 'white' }, best: ['b8c6'] }),
      ),
    ).toEqual({ reason: 'analysis.notAsOnBoard', ply: 3 });
    expect(reasonOf(withAt(0, cp(20, [])))).toEqual({
      reason: 'analysis.notAsOnBoard',
      ply: 0,
    });
  });

  it('takes a finished position only as the board scores it, with no line', () => {
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const bareKings = '8/8/4k3/8/8/4K3/8/8 w - - 0 1';
    expect(reasonOf([cp(0, [])], [stalemate])).toBe('ok');
    expect(reasonOf([cp(0, [])], [bareKings])).toBe('ok');
    const mate: PositionEvaluation = {
      score: { kind: 'mate', moves: 1 },
      best: [],
    };
    expect(reasonOf([mate], [stalemate])).toEqual({
      reason: 'analysis.notAsOnBoard',
      ply: 0,
    });
    expect(reasonOf([cp(-90_000, [])], [bareKings])).toEqual({
      reason: 'analysis.notAsOnBoard',
      ply: 0,
    });
    for (const wrong of [
      cp(900, []),
      { score: { kind: 'won', winner: 'black' }, best: [] },
      { score: { kind: 'won', winner: 'white' }, best: ['a7a6'] },
    ] satisfies PositionEvaluation[])
      expect(reasonOf(withAt(7, wrong))).toEqual({
        reason: 'analysis.notAsOnBoard',
        ply: 7,
      });
  });

  it(`saves a game of at most ${String(SAVED_ANALYSIS_MAX_PLIES)} plies (R-292)`, () => {
    const start = FENS[0] ?? '';
    const atCap = Array.from(
      { length: SAVED_ANALYSIS_MAX_PLIES + 1 },
      () => start,
    );
    expect(
      reasonOf(
        atCap.map(() => cp(20, ['e2e4'])),
        atCap,
      ),
    ).toBe('ok');
    // Refused before any other check: not even the count or a FEN is read.
    const overCap = Array.from(
      { length: SAVED_ANALYSIS_MAX_PLIES + 2 },
      () => 'not a fen',
    );
    expect(reasonOf([], overCap)).toEqual({ reason: 'analysis.tooLong' });
  });

  it('checks every score and line length before it reads a position', () => {
    const unreadable = ['not a fen', ...FENS.slice(1)];
    // The unreadable start is a programmer error once it is read ...
    expect(() => checkSavedAnalysis(unreadable, ANALYSIS)).toThrow();
    // ... but a cheap fault anywhere is refused before it is.
    expect(reasonOf(withAt(7, cp(200_000, [])), unreadable)).toEqual({
      reason: 'analysis.scoreOutOfRange',
      ply: 7,
    });
    expect(
      reasonOf(withAt(7, cp(0, shuffle(BEST_LINE_MAX + 1))), unreadable),
    ).toEqual({ reason: 'analysis.bestTooLong', ply: 7 });
    expect(reasonOf(ANALYSIS.slice(1), unreadable)).toEqual({
      reason: 'analysis.wrongCount',
    });
  });

  it('keeps a best line to 6 legal moves, what the page shows', () => {
    expect(BEST_LINE_MAX).toBe(6);
    expect(reasonOf(withAt(0, cp(0, shuffle(6))))).toBe('ok');
    expect(reasonOf(withAt(0, cp(0, shuffle(7))))).toEqual({
      reason: 'analysis.bestTooLong',
      ply: 0,
    });
  });

  it('refuses a best line with a move that is malformed or not legal in turn', () => {
    for (const best of [
      ['e2e5'],
      ['zz'],
      ['e2e4', 'e2e4'],
      ['e2e4', 'e7e5x'],
      ['e2e4q'],
    ])
      expect(reasonOf(withAt(0, cp(0, best)))).toEqual({
        reason: 'analysis.bestIllegal',
        ply: 0,
      });
  });

  it('names the first evaluation it refuses', () => {
    const twiceOnBoard = withAt(2, cp(25, []));
    twiceOnBoard[4] = cp(10, ['e2e5']);
    expect(reasonOf(twiceOnBoard)).toEqual({
      reason: 'analysis.notAsOnBoard',
      ply: 2,
    });
    const twiceOutOfRange = withAt(1, cp(200_000, ['e7e5']));
    twiceOutOfRange[5] = cp(-200_000, ['g7g6']);
    expect(reasonOf(twiceOutOfRange)).toEqual({
      reason: 'analysis.scoreOutOfRange',
      ply: 1,
    });
  });
});

describe('checkSavedAnalysisCount (R-292)', () => {
  const reason = (positions: number, evaluations: number): unknown => {
    const result = checkSavedAnalysisCount(positions, evaluations);
    return result.ok ? 'ok' : result.refusal;
  };

  it('takes one evaluation per position of a game within the cap', () => {
    expect(reason(8, 8)).toBe('ok');
    expect(
      reason(SAVED_ANALYSIS_MAX_PLIES + 1, SAVED_ANALYSIS_MAX_PLIES + 1),
    ).toBe('ok');
  });

  it('refuses a game over the cap before it compares the count', () => {
    expect(reason(SAVED_ANALYSIS_MAX_PLIES + 2, 3)).toEqual({
      reason: 'analysis.tooLong',
    });
  });

  it('refuses another count than the positions, and a game of none', () => {
    expect(reason(8, 7)).toEqual({ reason: 'analysis.wrongCount' });
    expect(reason(8, 9)).toEqual({ reason: 'analysis.wrongCount' });
    expect(reason(0, 0)).toEqual({ reason: 'analysis.wrongCount' });
  });
});

describe('checkSavedAnalysisShape (the checks that need no board)', () => {
  const reason = (
    positions: number,
    evaluations: readonly PositionEvaluation[],
  ): unknown => {
    const result = checkSavedAnalysisShape(positions, evaluations);
    return result.ok ? 'ok' : result.refusal;
  };

  it('takes a well-formed analysis, and never reads a board', () => {
    const illegal = ANALYSIS.map((e) => ({ ...e, best: ['a1a8'] }));
    expect(checkSavedAnalysisShape(8, illegal)).toEqual({
      ok: true,
      value: illegal,
    });
  });

  it('refuses a game over the cap, then another count', () => {
    expect(reason(SAVED_ANALYSIS_MAX_PLIES + 2, ANALYSIS)).toEqual({
      reason: 'analysis.tooLong',
    });
    expect(reason(9, ANALYSIS)).toEqual({ reason: 'analysis.wrongCount' });
  });

  it('refuses a score out of bounds or a line too long, naming the ply', () => {
    expect(reason(8, withAt(3, cp(200_000, ['b8c6'])))).toEqual({
      reason: 'analysis.scoreOutOfRange',
      ply: 3,
    });
    expect(reason(8, withAt(5, cp(0, shuffle(BEST_LINE_MAX + 1))))).toEqual({
      reason: 'analysis.bestTooLong',
      ply: 5,
    });
  });
});

describe('positionEvaluationsSchema', () => {
  it('reads what a browser sends', () => {
    expect(positionEvaluationsSchema.parse(ANALYSIS)).toEqual(ANALYSIS);
  });

  it('reads a line of BEST_LINE_MAX moves of up to 5 characters, and a game at the cap', () => {
    const line = [{ score: { kind: 'cp', cp: 0 }, best: shuffle(6) }];
    expect(positionEvaluationsSchema.safeParse(line).success).toBe(true);
    const promotion = [{ score: { kind: 'cp', cp: 0 }, best: ['e7e8q'] }];
    expect(positionEvaluationsSchema.safeParse(promotion).success).toBe(true);
    const atCap = Array.from({ length: SAVED_ANALYSIS_MAX_PLIES + 1 }, () =>
      cp(0, []),
    );
    expect(positionEvaluationsSchema.safeParse(atCap).success).toBe(true);
  });

  it('is bounded: no longer line, no longer move, no more evaluations than a game at the cap has', () => {
    const longLine = [
      { score: { kind: 'cp', cp: 0 }, best: shuffle(BEST_LINE_MAX + 1) },
    ];
    const longMove = [{ score: { kind: 'cp', cp: 0 }, best: ['e7e8qq'] }];
    const overCap = Array.from({ length: SAVED_ANALYSIS_MAX_PLIES + 2 }, () =>
      cp(0, []),
    );
    for (const input of [longLine, longMove, overCap])
      expect(positionEvaluationsSchema.safeParse(input).success).toBe(false);
  });

  it.each([
    ['not a list', { score: { kind: 'cp', cp: 0 }, best: [] }],
    ['a score of no kind', [{ score: { kind: 'eval', cp: 0 }, best: [] }]],
    ['centipawns as text', [{ score: { kind: 'cp', cp: '20' }, best: [] }]],
    ['a broken winner', [{ score: { kind: 'won', winner: 'draw' }, best: [] }]],
    [
      'a field too many',
      [{ score: { kind: 'cp', cp: 0 }, best: [], depth: 18 }],
    ],
    ['a best line of numbers', [{ score: { kind: 'cp', cp: 0 }, best: [1] }]],
  ])('refuses %s', (_, input) => {
    expect(positionEvaluationsSchema.safeParse(input).success).toBe(false);
  });
});
