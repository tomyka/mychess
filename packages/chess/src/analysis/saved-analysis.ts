/**
 * The rule a finished analysis meets before the server saves it (R-291):
 * well formed for its game, not re-computed. The server never runs the
 * engine; this only keeps out what no engine run could have produced.
 */
import { z } from 'zod';
import { ok, refuse, type Result } from '../result';
import { terminalScore, type PositionEvaluation } from './game-analysis';
import type { Score } from './score';
import { uciLineToSan } from './uci-line';

/**
 * The longest best line kept per position, in moves (half-moves): the page
 * shows at most this many (#473).
 */
export const BEST_LINE_MAX = 6;

/**
 * The longest game whose analysis is saved, in plies (R-292): it bounds the
 * server's work on a submitted analysis.
 */
export const SAVED_ANALYSIS_MAX_PLIES = 1200;

/** Far past any engine's centipawns (Stockfish's mate value is 32,000). */
const CP_MAX = 100_000;
const MATE_MAX = 500;

/**
 * A score as a request or a stored row carries it. Its issues carry zod's
 * own messages: the edge that reads it answers with its catalogue key.
 */
const scoreSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cp'), cp: z.number().int() }),
  z.strictObject({ kind: z.literal('mate'), moves: z.number().int() }),
  z.strictObject({
    kind: z.literal('won'),
    winner: z.enum(['white', 'black']),
  }),
]) satisfies z.ZodType<Score>;

/** The longest move in UCI notation: a promotion such as `e7e8q`. */
const UCI_MOVE_MAX = 5;

const positionEvaluationSchema = z.strictObject({
  score: scoreSchema,
  best: z.array(z.string().max(UCI_MOVE_MAX)).max(BEST_LINE_MAX),
}) satisfies z.ZodType<PositionEvaluation>;

/**
 * A game's evaluations by ply, as a request or a stored row carries them:
 * bounded, so a parse never holds more than a game at the cap could need.
 */
export const positionEvaluationsSchema = z
  .array(positionEvaluationSchema)
  .max(SAVED_ANALYSIS_MAX_PLIES + 1);

type Reason =
  | 'analysis.tooLong'
  | 'analysis.wrongCount'
  | 'analysis.scoreOutOfRange'
  | 'analysis.bestTooLong'
  | 'analysis.bestIllegal'
  | 'analysis.notAsOnBoard';

/** Why an analysis is not saved: a catalogue key, and the ply it is about. */
export interface SavedAnalysisCheckRefusal {
  readonly reason: Reason;
  /** The first ply refused; absent when the game or the count is wrong. */
  readonly ply?: number;
}

const within = (value: number, max: number): boolean =>
  Number.isInteger(value) && Math.abs(value) <= max;

/**
 * The checks that need no board: centipawns and mates within bounds, the
 * line no longer than BEST_LINE_MAX. A won score is left to the board.
 */
function shapeRefusal(evaluation: PositionEvaluation): Reason | null {
  const { score, best } = evaluation;
  if (score.kind === 'cp' && !within(score.cp, CP_MAX))
    return 'analysis.scoreOutOfRange';
  if (
    score.kind === 'mate' &&
    (score.moves === 0 || !within(score.moves, MATE_MAX))
  )
    return 'analysis.scoreOutOfRange';
  // The request schema bounds `best` first, so through the action this is
  // malformed, never bestTooLong; the rule guards callers that skip the schema.
  return best.length > BEST_LINE_MAX ? 'analysis.bestTooLong' : null;
}

function sameScore(a: Score, b: Score): boolean {
  if (a.kind === 'won') return b.kind === 'won' && a.winner === b.winner;
  if (a.kind === 'cp') return b.kind === 'cp' && a.cp === b.cp;
  return b.kind === 'mate' && a.moves === b.moves;
}

/**
 * The checks against the board. A position the game ends in (checkmate,
 * stalemate, bare material) has exactly the score the browser gives it
 * without the engine, and no line. A position in play has no won score
 * and a line of legal moves.
 */
function boardRefusal(
  fen: string | undefined,
  evaluation: PositionEvaluation,
): Reason | null {
  // Unreachable: the count is checked first; the index type still allows it.
  if (fen === undefined) return 'analysis.wrongCount';
  const { score, best } = evaluation;
  const over = terminalScore(fen);
  if (over !== null)
    return sameScore(over, score) && best.length === 0
      ? null
      : 'analysis.notAsOnBoard';
  if (score.kind === 'won' || best.length === 0) return 'analysis.notAsOnBoard';
  return uciLineToSan(fen, best).length === best.length
    ? null
    : 'analysis.bestIllegal';
}

/** The first evaluation `check` refuses, with its ply; null when none is. */
function firstRefusal(
  evaluations: readonly PositionEvaluation[],
  check: (evaluation: PositionEvaluation, ply: number) => Reason | null,
): SavedAnalysisCheckRefusal | null {
  for (const [ply, evaluation] of evaluations.entries()) {
    const reason = check(evaluation, ply);
    if (reason !== null) return { reason, ply };
  }
  return null;
}

/**
 * Whether `evaluationCount` evaluations can be an analysis of a game of
 * `positionCount` positions: a game of at most SAVED_ANALYSIS_MAX_PLIES
 * plies (checked first), exactly one evaluation per position. It needs
 * only the counts, so a server can apply it before it parses a body.
 */
export function checkSavedAnalysisCount(
  positionCount: number,
  evaluationCount: number,
): Result<undefined, SavedAnalysisCheckRefusal> {
  if (positionCount - 1 > SAVED_ANALYSIS_MAX_PLIES)
    return refuse('analysis.tooLong');
  if (positionCount === 0 || evaluationCount !== positionCount)
    return refuse('analysis.wrongCount');
  return ok();
}

/**
 * The checks of an analysis that need no board, for a game of
 * `positionCount` positions: the counts (checkSavedAnalysisCount), then
 * every score within bounds and every line no longer than BEST_LINE_MAX.
 * Cheap enough for every read of a saved analysis.
 */
export function checkSavedAnalysisShape(
  positionCount: number,
  evaluations: readonly PositionEvaluation[],
): Result<readonly PositionEvaluation[], SavedAnalysisCheckRefusal> {
  const counted = checkSavedAnalysisCount(positionCount, evaluations.length);
  if (!counted.ok) return counted;
  const refusal = firstRefusal(evaluations, shapeRefusal);
  return refusal === null ? ok(evaluations) : { ok: false, refusal };
}

/**
 * Whether `evaluations` is a well-formed analysis of the game whose
 * positions are `fens` (the start first): its shape
 * (checkSavedAnalysisShape), then each score as the board has it and each
 * best line legal. The cheap checks run over the whole game before any
 * position is read, so a payload the server refuses costs it little.
 */
export function checkSavedAnalysis(
  fens: readonly string[],
  evaluations: readonly PositionEvaluation[],
): Result<readonly PositionEvaluation[], SavedAnalysisCheckRefusal> {
  const shaped = checkSavedAnalysisShape(fens.length, evaluations);
  if (!shaped.ok) return shaped;
  const refusal = firstRefusal(evaluations, (evaluation, ply) =>
    boardRefusal(fens[ply], evaluation),
  );
  return refusal === null ? ok(evaluations) : { ok: false, refusal };
}
