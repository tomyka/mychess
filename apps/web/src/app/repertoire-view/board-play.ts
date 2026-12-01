// What a move played on the board means for the repertoire page: which
// legal moves join two squares, and whether the variation has it.
import {
  variationChildren,
  type BoardMove,
  type Marks,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';

/** The legal moves from `orig` to `dest`: one, or four promotions. */
export function movesBetween(
  legal: readonly BoardMove[],
  orig: string,
  dest: string,
): BoardMove[] {
  return legal.filter((m) => m.orig === orig && m.dest === dest);
}

/** The variation's move `san` from position `key`, if the variation has it. */
export function childBySan(
  graph: RepertoireGraph,
  variationId: string,
  key: string,
  san: string,
): RepertoireMove | undefined {
  return variationChildren(graph)(variationId)(key).find((m) => m.san === san);
}

/** A variation and the moves from its root. */
export interface Place {
  readonly variationId: string | null;
  readonly path: readonly RepertoireMove[];
}

/** Where the screen goes after a move is added: on to it, in its variation. */
export function placeAdded(
  graph: RepertoireGraph,
  at: Place,
  played: { readonly from: string; readonly san: string },
): Place {
  const { from, san } = played;
  const { variationId, path } = at;
  // A first move started the only variation (R-111).
  const variation = variationId ?? graph.variations.at(-1)?.id ?? null;
  const added = graph.moves.find(
    (m) =>
      m.from === from &&
      m.san === san &&
      variation !== null &&
      m.variations.includes(variation),
  );
  return {
    variationId: variation,
    path: added === undefined ? path : [...path, added],
  };
}

/** Whether draw mode's tap from `from` to `to` left an arrow or circle there. */
export function markChange(
  marks: Marks,
  from: string,
  to: string,
): { kind: 'arrow' | 'circle'; added: boolean } {
  if (from === to)
    return {
      kind: 'circle',
      added: marks.circles.some((c) => c.square === from),
    };
  return {
    kind: 'arrow',
    added: marks.arrows.some((a) => a.from === from && a.to === to),
  };
}
