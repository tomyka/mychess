/**
 * A repertoire's split position (R-241): the position its card shows.
 * Chapter 1's main line from its root, up to the first position where
 * chapter 1 holds more than one move (its own moves only, R-245); a line
 * without a branch ends on its last position; a repertoire without a
 * chapter shows the start position. The opening its card is grouped under
 * (R-258) is named from the same line.
 */
import { classifyKeys } from '../openings/classify';
import { openingFamily } from '../openings/family';
import { START_KEY } from '../position-key';
import type { RepertoireGraph } from './graph';
import { chapterChildren, chapterWalks } from './walk';

/** The positions of chapter 1's main line from its root to the split position. */
function splitLine(graph: RepertoireGraph): string[] {
  const [first] = graph.chapters;
  if (first === undefined) return [START_KEY];
  const children = chapterChildren(graph)(first.id);
  let key = first.rootKey;
  const keys = [key];
  for (const move of chapterWalks(graph)(first.id).mainLine()) {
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
 * deepest named position from chapter 1's root to its split position, or
 * null when none is named.
 */
export function repertoireOpening(graph: RepertoireGraph): string | null {
  return openingFamily(classifyKeys(splitLine(graph))?.name ?? null);
}
