// Engine scores and win percentages, ported from scalachess
// core/src/main/scala/eval.scala at 19e9ef9f (WinPercent, Cp.CEILING).

/**
 * An evaluation from White's side (R-287): centipawns, a forced mate in
 * `moves` (positive: White mates), or a game already decided on the board.
 */
export type Score =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number }
  | { readonly kind: 'won'; readonly winner: 'white' | 'black' };

/** An engine score as UCI reports it: from the side to move. */
export type MoverScore =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number };

const CEILING = 1000;
const MULTIPLIER = -0.00368208; // lila pull request 11148

/** A UCI score turned to White's side. */
export function fromSideToMove(score: MoverScore, turn: 'w' | 'b'): Score {
  if (turn === 'w') return score;
  return score.kind === 'cp'
    ? { kind: 'cp', cp: -score.cp }
    : { kind: 'mate', moves: -score.moves };
}

/** -1..1: how likely White is to win at `cp` centipawns. */
export function winningChances(cp: number): number {
  const chances = 2 / (1 + Math.exp(MULTIPLIER * cp)) - 1;
  return Math.min(1, Math.max(-1, chances));
}

/** Centipawns as scalachess's `forceAsCp` then `ceiled`: mates hit the ceiling. */
function ceiledCp(score: Score): number {
  if (score.kind === 'cp')
    return Math.min(CEILING, Math.max(-CEILING, score.cp));
  if (score.kind === 'mate') return score.moves > 0 ? CEILING : -CEILING;
  return score.winner === 'white' ? CEILING : -CEILING;
}

/** 0..100: White's chance to win the position. */
export function winPercent(score: Score): number {
  return 50 + 50 * winningChances(ceiledCp(score));
}

const FILL_MIN = 2;
const FILL_MAX = 98;

/**
 * 2..98: how much of the advantage bar White's side fills (spec: live
 * advantage bar). Win chance, not centipawns, so it does not saturate; the
 * clamp leaves a sliver for the side that is losing.
 */
export function advantageFill(score: Score): number {
  return Math.min(FILL_MAX, Math.max(FILL_MIN, winPercent(score)));
}
