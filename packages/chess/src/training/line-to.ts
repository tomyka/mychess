/**
 * The line so far to a move (R-143): the variation walk's path from the
 * variation's root to the move, in the first variation that holds it. After a
 * transposition that is the path the walk took first (as variationPlies).
 */
import {
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';

export interface LineTo {
  readonly variationId: string;
  readonly rootKey: string;
  /** From the root; the move asked about is last. */
  readonly moves: readonly RepertoireMove[];
}

/**
 * The line so far to every move of the graph, by move key: the first walk
 * path, variations in order, that holds the move, cut after it. Built once, it
 * answers every move of a repertoire.
 */
export function linesTo(graph: RepertoireGraph): ReadonlyMap<string, LineTo> {
  const out = new Map<string, LineTo>();
  const walks = variationWalks(graph);
  for (const { id: variationId, rootKey } of graph.variations) {
    for (const path of walks(variationId).paths()) {
      path.forEach((move, at) => {
        const key = moveKey(move.from, move.san);
        if (!out.has(key))
          out.set(key, { variationId, rootKey, moves: path.slice(0, at + 1) });
      });
    }
  }
  return out;
}

export function lineTo(
  graph: RepertoireGraph,
  key: string,
): LineTo | undefined {
  return linesTo(graph).get(key);
}
