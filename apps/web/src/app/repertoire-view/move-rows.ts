import { moveKey, type RepertoireMove, type WalkedMove } from '@mychess/chess';

/** A path's identity: its moves' keys. */
export const pathId = (path: readonly RepertoireMove[]): string =>
  path.map((m) => moveKey(m.from, m.san)).join(' ');

/** A move of the list: its chip. */
export interface MoveToken {
  readonly kind: 'move';
  readonly move: RepertoireMove;
  /** Half-moves after the chapter's root. */
  readonly ply: number;
  readonly path: readonly RepertoireMove[];
  /** Black's number shows at the start of a block or after variations. */
  readonly numbered: boolean;
  /**
   * It lands on a position the list goes on from elsewhere (a
   * Transposition): the line goes on there, not after this chip (#331).
   */
  readonly transposes: boolean;
}

/** The alternatives to the move before it, each a block of tokens. */
interface VariationsToken {
  readonly kind: 'variations';
  readonly blocks: readonly Token[][];
}

/** A move chip, or the variations that branch off before the next one. */
export type Token = MoveToken | VariationsToken;

/**
 * A line of the chapter's tree as tokens: the main move at each position,
 * its alternatives as variation blocks right after it, then the main line
 * goes on. Loops along the main line; recurses only into variations. How
 * the list folds them is `moveListLayout`'s (move-layout.ts).
 */
export function lineTokens(
  nodes: readonly WalkedMove[],
  ply: number,
  path: readonly RepertoireMove[],
): Token[] {
  const tokens: Token[] = [];
  let numbered = true;
  for (
    let at = nodes, p = ply, before = path;
    at[0] !== undefined;
    at = at[0].next, p += 1
  ) {
    const [main, ...alternatives] = at;
    const mainPath = [...before, main.move];
    tokens.push({
      kind: 'move',
      move: main.move,
      ply: p,
      path: mainPath,
      numbered,
      transposes: main.transposes,
    });
    if (alternatives.length > 0)
      tokens.push({
        kind: 'variations',
        blocks: alternatives.map((alt) => lineTokens([alt], p, before)),
      });
    numbered = alternatives.length > 0;
    before = mainPath;
  }
  return tokens;
}
