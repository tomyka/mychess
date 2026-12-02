// Move labels, ported from lila modules/tree/src/main/Advice.scala at
// f8b5c977 (CpAdvice, MateSequence, MateAdvice). R-287.
import type { Side } from '../repertoire/graph';
import { winningChances, type Score } from './score';

export type MoveLabel = 'inaccuracy' | 'mistake' | 'blunder';

// Advice.scala MateAdvice: a mate created or lost is an inaccuracy when the
// centipawn side of it is beyond 999, a mistake beyond 700, else a blunder.
const MATE_INACCURACY = 999;
const MATE_MISTAKE = 700;

const DROPS: readonly (readonly [number, MoveLabel])[] = [
  [0.3, 'blunder'],
  [0.2, 'mistake'],
  [0.1, 'inaccuracy'],
];

/** A score from `side`'s point of view, in lila's Score terms. */
type PovScore =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number }
  | { readonly kind: 'mated' }
  | { readonly kind: 'mateGiven' };

function pov(score: Score, side: Side): PovScore {
  const sign = side === 'white' ? 1 : -1;
  if (score.kind === 'cp') return { kind: 'cp', cp: sign * score.cp };
  if (score.kind === 'mate') return { kind: 'mate', moves: sign * score.moves };
  return score.winner === side ? { kind: 'mateGiven' } : { kind: 'mated' };
}

function cpAdvice(prev: number, next: number, mover: Side): MoveLabel | null {
  const change = winningChances(next) - winningChances(prev);
  const drop = mover === 'white' ? -change : change;
  return DROPS.find(([threshold]) => threshold <= drop)?.[1] ?? null;
}

type Sequence = 'created' | 'lost';

function sequenceOf(prev: PovScore, next: PovScore): Sequence | null {
  const nextLoses =
    next.kind === 'mated' || (next.kind === 'mate' && next.moves < 0);
  if (prev.kind === 'cp' && nextLoses) return 'created';
  const prevWins = prev.kind === 'mate' && prev.moves > 0;
  const nextWinsByMate = next.kind === 'mate' && next.moves > 0;
  if (prevWins && !nextWinsByMate && next.kind !== 'mateGiven') return 'lost';
  return null;
}

const cpOrZero = (score: PovScore): number =>
  score.kind === 'cp' ? score.cp : 0;

function bySize(value: number, inaccuracy: number, mistake: number): MoveLabel {
  if (value > inaccuracy) return 'inaccuracy';
  if (value > mistake) return 'mistake';
  return 'blunder';
}

function mateAdvice(prev: Score, next: Score, mover: Side): MoveLabel | null {
  const before = pov(prev, mover);
  const after = pov(next, mover);
  const sequence = sequenceOf(before, after);
  if (sequence === 'created')
    return bySize(-cpOrZero(before), MATE_INACCURACY, MATE_MISTAKE);
  if (sequence === 'lost')
    return bySize(cpOrZero(after), MATE_INACCURACY, MATE_MISTAKE);
  return null;
}

/**
 * The label of `mover`'s move from `prev` to `next` (both from White's
 * side), or null: lila's centipawn rule when both are centipawns, else its
 * mate rule.
 */
export function adviceOf(
  prev: Score,
  next: Score,
  mover: Side,
): MoveLabel | null {
  if (prev.kind === 'cp' && next.kind === 'cp')
    return cpAdvice(prev.cp, next.cp, mover);
  return mateAdvice(prev, next, mover);
}
