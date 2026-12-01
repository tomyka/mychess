/** The repertoire rows as zod parses them (parse at the edge), and the graph they make. */
import {
  arrowSchema,
  variationNameSourceSchema,
  circleSchema,
  nagSchema,
  type RepertoireGraph,
  type Side,
} from '@mychess/chess';
import { z } from 'zod';

export const variationRowsSchema = z.array(
  z.object({
    variationId: z.string().min(1),
    rootKey: z.string().min(1),
    nameSource: variationNameSourceSchema,
    intro: z.string().nullable(),
  }),
);

// Imported comments may be longer than a typed one (decision 4): no max here.
export const moveRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    fromKey: z.string().min(1),
    san: z.string().min(1),
    toKey: z.string().min(1),
    uci: z.string().min(4),
    arrows: z.array(arrowSchema),
    circles: z.array(circleSchema),
    comment: z.string().nullable(),
    nags: z.array(nagSchema),
  }),
);

export const linkRowsSchema = z.array(
  z.object({ moveId: z.uuid(), variationId: z.string().min(1) }),
);

type VariationRow = z.infer<typeof variationRowsSchema>[number];
type MoveRow = z.infer<typeof moveRowsSchema>[number];
type LinkRow = z.infer<typeof linkRowsSchema>[number];

/** The variation ids each move is linked to, by move id. */
function variationsByMove(links: readonly LinkRow[]): Map<string, string[]> {
  const held = new Map<string, string[]>();
  for (const link of links)
    held.set(link.moveId, [...(held.get(link.moveId) ?? []), link.variationId]);
  return held;
}

/** The graph the rows hold: variations and moves in `ord` order; a move's variations in variation order. */
export function graphOf(
  side: Side,
  variationRows: readonly VariationRow[],
  moveRows: readonly MoveRow[],
  links: readonly LinkRow[],
): RepertoireGraph {
  const place = new Map(variationRows.map((c, i) => [c.variationId, i]));
  const held = variationsByMove(links);
  const inOrder = (ids: readonly string[]) =>
    ids.toSorted((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0));
  return {
    side,
    variations: variationRows.map((c) => ({
      id: c.variationId,
      rootKey: c.rootKey,
      intro: c.intro,
      nameSource: c.nameSource,
    })),
    moves: moveRows.map((m) => ({
      from: m.fromKey,
      to: m.toKey,
      san: m.san,
      uci: m.uci,
      arrows: m.arrows,
      circles: m.circles,
      comment: m.comment,
      nags: m.nags,
      variations: inOrder(held.get(m.id) ?? []),
    })),
  };
}
