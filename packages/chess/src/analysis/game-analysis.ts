import { Chess } from 'chess.js';
import { gameAccuracy } from './accuracy';
import { sideToMove } from '../position-key';
import type { Side } from '../repertoire/graph';
import { adviceOf, type MoveLabel } from './advice';
import type { Score } from './score';
import { uciLineToSan } from './uci-line';

/**
 * Nodes the engine searches per position (R-288): about depth 16-18 for
 * Stockfish 19 lite. A fixed count on one thread gives every device the
 * same analysis. Calibrated in #469 task 11 on a 41-move game (82
 * positions), production build, Chromium 159 on an Apple M4: Analyse to
 * the summary in 29-31 s (mean 30 s, four runs). A mid-range phone at 4x
 * slower takes about 120 s, computed: DevTools CPU throttling does not reach
 * the engine's Web Worker ("only supported for pages, not workers").
 * 450,000 would put the phone over 2 minutes, so 400,000 stays.
 */
export const ENGINE_NODES_PER_POSITION = 400_000;

/** One position as the engine saw it: its score and its best line (UCI). */
export interface PositionEvaluation {
  readonly score: Score;
  readonly best: readonly string[];
}

export interface BestMove {
  readonly san: readonly string[];
  readonly from: string;
  readonly to: string;
  readonly score: Score;
}

/** The position after a ply's move (ply 0: the start, no move). */
export interface MoveAnalysis {
  readonly score: Score;
  readonly label: MoveLabel | null;
  readonly best: BestMove | null;
}

export interface SideSummary {
  readonly inaccuracy: number;
  readonly mistake: number;
  readonly blunder: number;
  readonly accuracy: number;
}

export interface GameAnalysis {
  readonly moves: readonly MoveAnalysis[];
  readonly summary: {
    readonly white: SideSummary;
    readonly black: SideSummary;
  } | null;
}

/** A game over on the board, scored without the engine; null when in play. */
export function terminalScore(fen: string): Score | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate())
    return { kind: 'won', winner: chess.turn() === 'w' ? 'black' : 'white' };
  if (chess.isStalemate() || chess.isInsufficientMaterial())
    return { kind: 'cp', cp: 0 };
  return null;
}

const moverOf = (fen: string): Side =>
  sideToMove(fen) === 'b' ? 'black' : 'white';

function bestMove(
  fen: string,
  evaluation: PositionEvaluation,
): BestMove | null {
  const [first] = evaluation.best;
  const san = uciLineToSan(fen, evaluation.best);
  if (first === undefined || san.length === 0) return null;
  return {
    san,
    from: first.slice(0, 2),
    to: first.slice(2, 4),
    score: evaluation.score,
  };
}

function moveAt(
  fenBefore: string | undefined,
  before: PositionEvaluation | undefined,
  here: PositionEvaluation,
): MoveAnalysis {
  if (before === undefined || fenBefore === undefined)
    return { score: here.score, label: null, best: null };
  const label = adviceOf(before.score, here.score, moverOf(fenBefore));
  return {
    score: here.score,
    label,
    best: label === null ? null : bestMove(fenBefore, before),
  };
}

function summaryOf(
  fens: readonly string[],
  moves: readonly MoveAnalysis[],
): GameAnalysis['summary'] {
  // movers[i] played the move that leads to position i + 1.
  const movers = fens.slice(0, -1).map(moverOf);
  const [start] = movers;
  if (start === undefined) return null;
  const accuracy = gameAccuracy(
    start,
    moves.map((m) => m.score),
  );
  if (accuracy === null) return null;
  const side = (who: Side): SideSummary => {
    const own = moves.filter((_, ply) => movers[ply - 1] === who);
    const count = (label: MoveLabel): number =>
      own.filter((m) => m.label === label).length;
    return {
      inaccuracy: count('inaccuracy'),
      mistake: count('mistake'),
      blunder: count('blunder'),
      accuracy: Math.round(accuracy[who]),
    };
  };
  return { white: side('white'), black: side('black') };
}

/**
 * The analysis of a game from its positions (`fens`, the start first) and
 * the evaluations done so far, in order from the start. The summary comes
 * once every position is evaluated.
 */
export function analyseGame(
  fens: readonly string[],
  evaluations: readonly PositionEvaluation[],
): GameAnalysis {
  if (evaluations.length > fens.length)
    throw new RangeError(
      `${String(evaluations.length)} evaluations for ${String(fens.length)} positions`,
    );
  const moves = evaluations.map((here, ply) =>
    moveAt(fens[ply - 1], evaluations[ply - 1], here),
  );
  const complete = evaluations.length === fens.length && fens.length > 0;
  return { moves, summary: complete ? summaryOf(fens, moves) : null };
}
