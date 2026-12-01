/**
 * What tells apart variations of one repertoire that would show the same title
 * (R-158): each variation's opening ECO code and the first move of its main
 * line where it parts from the others, as in "Karo-Kano gynyba (B12, 3. e5)".
 */
import {
  moveKey,
  type Variation,
  type RepertoireGraph,
  type RepertoireMove,
} from './graph';
import { variationOpening } from './naming';
import { numbering, type MoveParts } from './notation';
import { variationWalks } from './walk';

export interface VariationDistinction {
  /** The opening's ECO code, or null when the variation has none. */
  readonly eco: string | null;
  /**
   * The first move of its main line that no other variation's shares, written
   * apart (R-268); null when the main line is a prefix of, or equal to,
   * another's.
   */
  readonly firstMove: MoveParts | null;
}

/**
 * The variation's ECO code: that of the named line its main line reaches
 * (R-216), else its stored taxonomy code, else none.
 */
function ecoOf(
  variation: Variation,
  line: readonly RepertoireMove[],
): string | null {
  const code = variationOpening(variation, line)?.code;
  if (code !== undefined) return code;
  return variation.nameSource.kind === 'eco' ? variation.nameSource.eco : null;
}

/** How many leading move keys `a` and `b` share. */
function commonPrefix(a: readonly string[], b: readonly string[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/** A variation with its main line and that line's move keys. */
interface Lined {
  readonly variation: Variation;
  readonly line: readonly RepertoireMove[];
  readonly keys: readonly string[];
}

/**
 * The move of `own`'s main line just past its longest common prefix with any
 * other variation's (the deepest divergence), or null when the whole line is
 * shared with one of them.
 */
function firstMoveOf(own: Lined, others: readonly Lined[]): MoveParts | null {
  const ply = Math.max(0, ...others.map((o) => commonPrefix(own.keys, o.keys)));
  const move = own.line[ply];
  if (move === undefined) return null;
  return numbering(own.variation.rootKey).parts(ply, move);
}

/** Each variation's ECO code and distinct first move, by variation id. */
export function variationDistinctions(
  graph: RepertoireGraph,
): ReadonlyMap<string, VariationDistinction> {
  const walks = variationWalks(graph);
  const lined = graph.variations.map((variation): Lined => {
    const line = walks(variation.id).mainLine();
    const keys = line.map((m) => moveKey(m.from, m.san));
    return { variation, line, keys };
  });
  return new Map(
    lined.map((own) => {
      const others = lined.filter((o) => o !== own);
      const distinction: VariationDistinction = {
        eco: ecoOf(own.variation, own.line),
        firstMove: firstMoveOf(own, others),
      };
      return [own.variation.id, distinction] as const;
    }),
  );
}
