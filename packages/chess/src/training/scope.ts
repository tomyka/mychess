/**
 * What a training question is about: a set of moves, a line or a variation
 * (R-56), and the repertoires a player trains. Each resolves to the
 * review keys of its player moves, so no caller filters the opponent's moves
 * or builds a key by hand.
 */
import {
  isPlayerMove,
  moveKey,
  playerKeys,
  type RepertoireGraph,
  type RepertoireMove,
} from '../repertoire/graph';
import { variationWalks, type VariationWalk } from '../repertoire/walk';

/** One of the player's repertoires, as training sees it. */
export interface TrainingRepertoire {
  readonly id: string;
  readonly graph: RepertoireGraph;
  /**
   * False when the repertoire is excluded from training: the player paused
   * their Assignment of it (R-46). It stays assigned but adds no Reviews and
   * no new moves; its moves still count as held, so their Reviews do not go
   * dormant.
   */
  readonly active: boolean;
}

/**
 * The moves a question covers: review keys as they are, one line of a variation
 * (as `lines` returns it), or a whole variation. A line or a variation covers its
 * player moves only.
 */
export type Scope =
  | { readonly kind: 'moves'; readonly keys: readonly string[] }
  | {
      readonly kind: 'line';
      readonly graph: RepertoireGraph;
      readonly line: readonly RepertoireMove[];
    }
  | {
      readonly kind: 'variation';
      readonly graph: RepertoireGraph;
      readonly variationId: string;
    };

const keysOf = (
  graph: RepertoireGraph,
  moves: readonly RepertoireMove[],
): string[] => [
  ...new Set(
    moves
      .filter((m) => isPlayerMove(graph, m))
      .map((m) => moveKey(m.from, m.san)),
  ),
];

/**
 * The review keys of a variation's own moves, each once, in line order, from
 * the variation's walk: a caller walking every variation builds the walks once
 * (`variationWalks`) and asks for each variation's keys here.
 */
export const variationKeysOf = (
  graph: RepertoireGraph,
  walk: VariationWalk,
): string[] => keysOf(graph, walk.moves());

/** The review keys a scope covers, each once, in line order. */
export function scopeKeys(scope: Scope): string[] {
  switch (scope.kind) {
    case 'moves':
      return [...new Set(scope.keys)];
    case 'line':
      return keysOf(scope.graph, scope.line);
    case 'variation':
      return variationKeysOf(
        scope.graph,
        variationWalks(scope.graph)(scope.variationId),
      );
  }
}

/**
 * The keys of `tracked` that are player moves of `graph`, in their order:
 * the player's tracked moves narrowed to one repertoire (R-53: a Review is
 * the player's, whichever repertoire it was learned through).
 */
export function trackedIn(
  graph: RepertoireGraph,
  tracked: Iterable<string>,
): string[] {
  const own = new Set(playerKeys(graph));
  return [...tracked].filter((key) => own.has(key));
}

/**
 * Every own move of the repertoires, paused ones included: any move of a
 * graph, so its Review stays out of dormancy (R-44, R-46). Not what training
 * offers: `heldMoves` (queue.ts) is the own moves a variation walk of the
 * active repertoires reaches.
 */
export function repertoireKeys(
  repertoires: readonly TrainingRepertoire[],
): ReadonlySet<string> {
  return new Set(repertoires.flatMap((r) => playerKeys(r.graph)));
}
