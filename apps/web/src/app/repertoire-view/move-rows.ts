import { moveKey, type RepertoireMove, type WalkedMove } from '@mychess/chess';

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
 * goes on. Loops along the main line; recurses only into variations.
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

/** The lines a run of variations holds: each block's, nested ones too. */
export function lineCount(blocks: readonly (readonly Token[])[]): number {
  return blocks.reduce(
    (sum, block) =>
      sum +
      block.reduce(
        (lines, token) =>
          token.kind === 'variations' ? lines + lineCount(token.blocks) : lines,
        1,
      ),
    0,
  );
}

const sameMove = (a: RepertoireMove, b: RepertoireMove | undefined): boolean =>
  b !== undefined && moveKey(a.from, a.san) === moveKey(b.from, b.san);

/** Does `path` go through `start`: the same moves, then maybe more? */
const startsWith = (
  path: readonly RepertoireMove[],
  start: readonly RepertoireMove[],
): boolean => start.every((move, i) => sameMove(move, path[i]));

/**
 * Is `path` inside the run: does it go through one of its blocks' first
 * moves? Then the run holds the move it leads to.
 */
export function runHolds(
  blocks: readonly (readonly Token[])[],
  path: readonly RepertoireMove[],
): boolean {
  return blocks.some(
    ([first]) => first?.kind === 'move' && startsWith(path, first.path),
  );
}

/**
 * Does `path` go through one of `tokens`: one of its moves, or into one of
 * its runs? Then the current move is among them.
 */
export function tokensHold(
  tokens: readonly Token[],
  path: readonly RepertoireMove[],
): boolean {
  return tokens.some((token) =>
    token.kind === 'move'
      ? startsWith(path, token.path)
      : runHolds(token.blocks, path),
  );
}

/** The half-moves a long first-level variation shows before "... N more" (R-261). */
const SHOWN_HALF_MOVES = 6;

/** A variation block cut after its first half-moves (R-261). */
interface ShortBlock {
  /** Its first half-moves, with the runs among them and after the last. */
  readonly shown: readonly Token[];
  /** The rest, its runs folded with it; its first move numbered, as after a break. */
  readonly hidden: readonly Token[];
  /** The half-moves of the block's own line in `hidden`, its runs' not counted. */
  readonly hiddenMoves: number;
}

/** Where `block` is cut: at its move after the first `SHOWN_HALF_MOVES`. */
function cutOf(block: readonly Token[]): number {
  let moves = 0;
  for (const [index, token] of block.entries()) {
    if (token.kind !== 'move') continue;
    if (moves === SHOWN_HALF_MOVES) return index;
    moves += 1;
  }
  return block.length;
}

/**
 * A variation block shortened to its first `SHOWN_HALF_MOVES` half-moves
 * (R-261); a block no longer than that hides nothing.
 */
export function shortened(block: readonly Token[]): ShortBlock {
  const cut = cutOf(block);
  // The rest starts after a break, so Black's first move shows its number.
  const hidden = block
    .slice(cut)
    .map((token, i) =>
      i === 0 && token.kind === 'move' ? { ...token, numbered: true } : token,
    );
  return {
    shown: block.slice(0, cut),
    hidden,
    hiddenMoves: hidden.filter((token) => token.kind === 'move').length,
  };
}

/** A stretch of the main line's moves, written as one wrapping line. */
interface LineStretch {
  readonly kind: 'line';
  readonly moves: MoveToken[];
}

/**
 * The main line's tokens (`lineTokens` at the root) as the list writes
 * them: its moves in stretches, each run of variations between two.
 */
export function stretchesOf(
  tokens: readonly Token[],
): (LineStretch | VariationsToken)[] {
  const stretches: (LineStretch | VariationsToken)[] = [];
  for (const token of tokens) {
    const last = stretches.at(-1);
    if (token.kind === 'variations') stretches.push(token);
    else if (last?.kind === 'line') last.moves.push(token);
    else stretches.push({ kind: 'line', moves: [token] });
  }
  return stretches;
}
