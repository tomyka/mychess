// Accuracy per side, ported from lila
// modules/analyse/src/main/AccuracyPercent.scala at f8b5c977
// (fromWinPercents, gameAccuracy: a mean of the volatility-weighted mean
// and the harmonic mean) and scalalib Maths.scala at d5eceb91. R-287.
import type { Side } from '../side';
import { winPercent, type Score } from './score';

interface Accuracy {
  readonly white: number;
  readonly black: number;
}

/** One move's accuracy from the mover's win % before and after it. */
function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw =
    103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) -
    3.166924740191411;
  return Math.min(100, Math.max(0, raw + 1)); // lila's uncertainty bonus
}

/** Population standard deviation (scalalib Maths.standardDeviation). */
function deviation(values: readonly number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance =
    values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Scala's `sliding(size)`: one window of all when the list is shorter. */
function sliding<T>(values: readonly T[], size: number): T[][] {
  if (values.length <= size) return [[...values]];
  return Array.from({ length: values.length - size + 1 }, (_, i) =>
    values.slice(i, i + size),
  );
}

/** The weight of each move: its window's volatility, within 0.5 and 12. */
function weightsOf(wins: readonly number[]): number[] {
  const size = Math.min(8, Math.max(2, Math.floor((wins.length - 1) / 10)));
  const lead = Math.max(0, Math.min(size, wins.length) - 2);
  const windows = [
    ...Array.from({ length: lead }, () => wins.slice(0, size)),
    ...sliding(wins, size),
  ];
  return windows.map((w) => Math.min(12, Math.max(0.5, deviation(w))));
}

interface Weighted {
  readonly side: Side;
  readonly accuracy: number;
  readonly weight: number;
}

function sideAccuracy(moves: readonly Weighted[], side: Side): number | null {
  const own = moves.filter((m) => m.side === side);
  if (own.length === 0) return null;
  const weight = own.reduce((sum, m) => sum + m.weight, 0);
  const weighted =
    own.reduce((sum, m) => sum + m.accuracy * m.weight, 0) / weight;
  const harmonic =
    own.length / own.reduce((sum, m) => sum + 1 / Math.max(1, m.accuracy), 0);
  return (weighted + harmonic) / 2;
}

/**
 * Each side's accuracy, 0..100, from the evaluation of every position of
 * the game including the first (White's side) and who played each move
 * (`movers[i]` played the move into position i + 1); null until both sides
 * have moved.
 */
export function gameAccuracy(
  movers: readonly Side[],
  scores: readonly Score[],
): Accuracy | null {
  const wins = scores.map(winPercent);
  const weights = weightsOf(wins);
  const moves: Weighted[] = wins.slice(1).map((after, i) => {
    const before = wins[i] ?? after;
    const side = movers[i];
    if (side === undefined) throw new RangeError('a move without a mover');
    const accuracy =
      side === 'white'
        ? moveAccuracy(before, after)
        : moveAccuracy(after, before);
    return { side, accuracy, weight: weights[i] ?? 0.5 };
  });
  const white = sideAccuracy(moves, 'white');
  const black = sideAccuracy(moves, 'black');
  return white === null || black === null ? null : { white, black };
}
