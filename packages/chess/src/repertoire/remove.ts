/**
 * What removing a move takes out of a variation. Kept apart from `edit.ts`
 * (which also renames the variation, R-104) so the browser can preview a
 * removal without loading the ECO tables the naming needs (S3 decision 17).
 */
import {
  variationOf,
  type Variation,
  type RepertoireGraph,
  type RepertoireMove,
} from './graph';
import { variationWalks } from './walk';

/** Whether `move` is `san` played from `fromKey`. */
export const same = (
  move: RepertoireMove,
  fromKey: string,
  san: string,
): boolean => move.from === fromKey && move.san === san;

/** The moves a variation's root reaches. */
export const walkedMoves = (
  graph: RepertoireGraph,
  variation: Variation,
): readonly RepertoireMove[] => variationWalks(graph)(variation.id).moves();

/** `move` no longer in the variation `variationId`. */
export function withoutVariation(
  move: RepertoireMove,
  variationId: string,
): RepertoireMove {
  return {
    ...move,
    variations: move.variations.filter((c) => c !== variationId),
  };
}

/** Moves of a variation its root no longer reaches leave the variation. */
function prune(graph: RepertoireGraph, variation: Variation): RepertoireGraph {
  const kept = new Set(walkedMoves(graph, variation));
  const moves = graph.moves.map((m) =>
    kept.has(m) ? m : withoutVariation(m, variation.id),
  );
  return { ...graph, moves: moves.filter((m) => m.variations.length > 0) };
}

/**
 * `graph` without `san` from `fromKey` in `variation`, and without every move
 * of the variation that only it reached. A move still reachable another way (a
 * transposition) or used by another variation stays. Names are left as they
 * were: `removeMove` renames.
 */
export function withoutMove(
  graph: RepertoireGraph,
  variation: Variation,
  fromKey: string,
  san: string,
): RepertoireGraph {
  const moves = graph.moves.map((m) =>
    same(m, fromKey, san) ? withoutVariation(m, variation.id) : m,
  );
  return prune({ ...graph, moves }, variation);
}

const movesIn = (graph: RepertoireGraph, variationId: string): number =>
  graph.moves.filter((m) => m.variations.includes(variationId)).length;

/**
 * How many of a variation's moves after `san` from `fromKey` removing it takes
 * along: those only it reached. Zero for an unknown variation or a move the
 * variation does not have.
 */
export function removalCount(
  graph: RepertoireGraph,
  variationId: string,
  fromKey: string,
  san: string,
): number {
  const variation = variationOf(graph, variationId);
  if (variation === undefined) return 0;
  const after = withoutMove(graph, variation, fromKey, san);
  const gone = movesIn(graph, variationId) - movesIn(after, variationId);
  return Math.max(gone - 1, 0);
}
