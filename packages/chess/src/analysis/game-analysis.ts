import { Chess } from 'chess.js';
import { gameAccuracy } from './accuracy';
import { sideToMove } from '../position-key';
import type { Side } from '../side';
import { labelOf, type MoveLabel } from './move-label';
import type { Score } from './score';
import { uciLineToSan } from './uci-line';

/**
 * Nodes the engine searches per position (R-288): about depth 16-18 for
 * Stockfish 19 lite. A fixed count per position, each part of the game on
 * one thread, from a clean hash (R-297), gives every device the same analysis. Calibrated in
 * #469 task 11 on a 41-move game (82 positions), production build,
 * Chromium 159 on an Apple M4: 29-31 s on one engine. DevTools CPU
 * throttling does not reach a Web Worker ("only supported for pages, not
 * workers"), so phone figures are computed at 4x slower. R-290 keeps this
 * budget and splits the work instead (ENGINE_PARTS).
 */
export const ENGINE_NODES_PER_POSITION = 400_000;

/**
 * Engines run side by side over a game (R-290, amended by R-297): this many
 * single-threaded workers take the positions nearest the one on screen
 * first (visitOrder), each search from a clean hash, so a position's
 * result is the same on every device. Measured in #473
 * on the same 41-move game, production build, Chromium on an Apple M4:
 * 26.7 s on one worker; with the pool, 8.5-9.0 s (mean 8.7 s, three
 * runs), so a mid-range phone at 4x slower takes about 35 s.
 */
export const ENGINE_PARTS = 4;

/**
 * How long a new engine has to say it is ready before analysis stops waiting
 * and says the engine could not be loaded (R-294). It covers start-up only:
 * a search that is slow but running is never cut off.
 */
export const ENGINE_START_TIMEOUT_MS = 20_000;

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
  /** By ply; undefined where the position is not evaluated yet. */
  readonly moves: readonly (MoveAnalysis | undefined)[];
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
  const label = labelOf(before.score, here.score, moverOf(fenBefore));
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
  if (movers.length === 0) return null;
  const accuracy = gameAccuracy(
    movers,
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
 * the evaluations done so far, by ply, with gaps where a position is not
 * evaluated yet (R-290: parts finish in any order). A move is labelled once
 * both its positions are evaluated; the summary comes once every position
 * is.
 */
export function analyseGame(
  fens: readonly string[],
  evaluations: readonly (PositionEvaluation | undefined)[],
): GameAnalysis {
  if (evaluations.length > fens.length)
    throw new RangeError(
      `${String(evaluations.length)} evaluations for ${String(fens.length)} positions`,
    );
  // Array.from reads a hole as undefined, so a sparse array is a gap too.
  const moves = Array.from(evaluations, (here, ply) =>
    here === undefined
      ? undefined
      : moveAt(fens[ply - 1], evaluations[ply - 1], here),
  );
  const known = moves.filter((m): m is MoveAnalysis => m !== undefined);
  const complete = fens.length > 0 && known.length === fens.length;
  return { moves, summary: complete ? summaryOf(fens, known) : null };
}
