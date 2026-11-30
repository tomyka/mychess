import {
  chapterOf,
  moveNumber,
  sanParts,
  sideToMove,
  type RepertoireGraph,
  type RepertoireMove,
  type SanParts,
} from '@mychess/chess';

/** The current move's number ("6...") and its SAN parts, apart. */
export function moveLabelParts(
  graph: RepertoireGraph,
  chapterId: string,
  path: readonly RepertoireMove[],
  move: RepertoireMove,
): { readonly number: string; readonly san: SanParts } {
  const root = chapterOf(graph, chapterId)?.rootKey ?? move.from;
  return {
    number: moveNumber(path.length - 1, sideToMove(root) === 'w'),
    san: sanParts(move.san, move.nags),
  };
}

/** "6... a6": the current move with its number, as the move list writes it. */
export function moveLabel(
  graph: RepertoireGraph,
  chapterId: string,
  path: readonly RepertoireMove[],
  move: RepertoireMove,
): string {
  const { number, san } = moveLabelParts(graph, chapterId, path, move);
  return `${number} ${san.move}${san.position}`;
}
