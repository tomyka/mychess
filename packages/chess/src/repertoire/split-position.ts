/**
 * A repertoire's split position (R-241): the position its card shows.
 * Variation 1's main line from its root, up to the first position where
 * variation 1 holds more than one move (its own moves only, R-245); a line
 * without a branch ends on its last position; a repertoire without a
 * variation shows the start position. The opening its card is grouped under
 * (R-258) is named from the same line.
 */
import { classifyKeys } from '../openings/classify';
import { openingFamily } from '../openings/family';
import { START_KEY } from '../position-key';
import type { RepertoireGraph } from './graph';
import { variationChildren, variationWalks } from './walk';

/** The positions of variation 1's main line from its root to the split position. */
function splitLine(graph: RepertoireGraph): string[] {
  const [first] = graph.variations;
  if (first === undefined) return [START_KEY];
  const children = variationChildren(graph)(first.id);
  let key = first.rootKey;
  const keys = [key];
  for (const move of variationWalks(graph)(first.id).mainLine()) {
    if (children(key).length > 1) break;
    key = move.to;
    keys.push(key);
  }
  return keys;
}

export function splitPosition(graph: RepertoireGraph): string {
  return splitLine(graph).at(-1) ?? START_KEY;
}

/**
 * The opening a repertoire is grouped under (R-258): the family of the
 * deepest named position from variation 1's root to its split position, or
 * null when none is named.
 */
export function repertoireOpening(graph: RepertoireGraph): string | null {
  return openingFamily(classifyKeys(splitLine(graph))?.name ?? null);
}
