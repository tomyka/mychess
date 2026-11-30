/**
 * A repertoire's split position (R-241): the position its card shows.
 * Chapter 1's main line from its root, up to the first position where
 * chapter 1 holds more than one move (its own moves only, R-245); a line
 * without a branch ends on its last position; a repertoire without a
 * chapter shows the start position.
 */
import { START_KEY } from '../position-key';
import type { RepertoireGraph } from './graph';
import { chapterChildren, chapterWalks } from './walk';

export function splitPosition(graph: RepertoireGraph): string {
  const [first] = graph.chapters;
  if (first === undefined) return START_KEY;
  const children = chapterChildren(graph)(first.id);
  let key = first.rootKey;
  for (const move of chapterWalks(graph)(first.id).mainLine()) {
    if (children(key).length > 1) return key;
    key = move.to;
  }
  return key;
}
