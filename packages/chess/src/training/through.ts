/**
 * The moves on the lines through given positions (R-326): a prep check asks
 * the own-side moves of every line that passes through a meeting point, the
 * moves leading to it and every continuation after it. Lines are taken over
 * the union of the graphs' moves by position key, so a transposition into
 * or out of a meeting point counts.
 */
import {
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from '../repertoire/graph';

type Step = (move: RepertoireMove) => readonly [string, string];

/** Every position reached from `keys` along `moves`, `step` giving each move's direction. */
function reached(
  moves: readonly RepertoireMove[],
  keys: ReadonlySet<string>,
  step: Step,
): Set<string> {
  const edges = new Map<string, string[]>();
  for (const move of moves) {
    const [from, to] = step(move);
    edges.set(from, [...(edges.get(from) ?? []), to]);
  }
  const seen = new Set(keys);
  const stack = [...keys];
  for (let key = stack.pop(); key !== undefined; key = stack.pop()) {
    for (const next of edges.get(key) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(next);
    }
  }
  return seen;
}

/**
 * The move keys of `graphs` on a line through any of `keys`: a move whose
 * position leads on to one of them, or that is played from one of them or
 * after it.
 */
export function movesThrough(
  graphs: readonly RepertoireGraph[],
  keys: ReadonlySet<string>,
): ReadonlySet<string> {
  const moves = graphs.flatMap((g) => g.moves);
  const after = reached(moves, keys, (m) => [m.from, m.to]);
  const before = reached(moves, keys, (m) => [m.to, m.from]);
  return new Set(
    moves
      .filter((m) => after.has(m.from) || before.has(m.to))
      .map((m) => moveKey(m.from, m.san)),
  );
}
