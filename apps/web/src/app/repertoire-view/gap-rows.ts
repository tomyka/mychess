// The gaps from the player's games as the repertoire page lists them
// (R-323): each gap's line from its variation's root to the position, as
// the move list writes moves (R-268), and the opponent move numbered on.
import {
  gapLines,
  lineText,
  variationNumbering,
  type RepertoireGraph,
} from '@mychess/chess';
import type { RepertoireGap } from '../../lib/repertoire-gaps';

/** One gap as a row shows it. */
export interface GapRow {
  readonly gap: RepertoireGap;
  /** The line to the position: "1. e4 e5 2. Nf3". */
  readonly line: string;
  /** The opponent move, numbered: "2... d6". */
  readonly move: string;
}

/**
 * How many gaps the list shows: those with a row, so the summary's count
 * and the list are the same gaps (#520).
 */
export const shownGapCount = (
  graph: RepertoireGraph,
  gaps: readonly RepertoireGap[],
): number => gapRows(graph, gaps).length;

/**
 * The rows of `gaps` in their order, each with the line to its position in
 * `graph`; a gap no own line of `graph` reaches (edited away since the
 * page loaded) has no row.
 */
export function gapRows(
  graph: RepertoireGraph,
  gaps: readonly RepertoireGap[],
): GapRow[] {
  if (gaps.length === 0) return [];
  const lineTo = gapLines(graph);
  return gaps.flatMap((gap) => {
    const line = lineTo(gap.fromKey);
    if (line === null) return [];
    const numbered = variationNumbering(graph, line.variationId);
    return [
      {
        gap,
        line: lineText(line.moves, numbered),
        move: numbered.text(line.moves.length, { san: gap.san, nags: [] }),
      },
    ];
  });
}
