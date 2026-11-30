import { moveKey, type RepertoireMove } from '@mychess/chess';
import { pathId, type MoveToken, type Token } from './move-rows';

/**
 * The move list's folding policy (docs/design/repertoire-screen.md, "The
 * move list"; R-254, R-255, R-261, R-262): from a chapter's tokens, the
 * current move and the open keys the viewer toggled, the items the list
 * writes. A component only renders the items and sends an item's
 * `openKey` back on a click.
 */

/** A folded nested run's "+N" badge (R-262): its lines, and the key that opens it. */
export interface BadgeItem {
  readonly openKey: string;
  readonly lines: number;
}

/** A move's chip, with the badge of the folded run right after it, if one is. */
export interface MoveItem {
  readonly kind: 'move';
  readonly token: MoveToken;
  readonly badge: BadgeItem | null;
}

/** "... N more" (R-261): a shortened variation's hidden half-moves; a click opens them. */
export interface MoreItem {
  readonly kind: 'more';
  readonly openKey: string;
  readonly hiddenMoves: number;
}

/** "Fold": before what a click opened; a click folds it again. */
export interface FoldItem {
  readonly kind: 'fold';
  readonly openKey: string;
}

/** A variation block: 0 deep off the main line, one more per nesting. */
export interface BlockItem {
  readonly kind: 'block';
  readonly key: string;
  readonly depth: number;
  readonly items: readonly InlineItem[];
}

/** What a variation block writes inline. */
export type InlineItem = MoveItem | MoreItem | FoldItem | BlockItem;

/** A stretch of the main line's moves, written as one wrapping line. */
interface StretchItem {
  readonly kind: 'stretch';
  readonly key: string;
  readonly moves: readonly MoveItem[];
}

/** A run of variations off the main line: its blocks, which always show (R-255). */
interface RunItem {
  readonly kind: 'run';
  readonly key: string;
  readonly blocks: readonly BlockItem[];
}

/** The main line's parts: its stretches, each run of variations between two. */
export type MainLineItem = StretchItem | RunItem;

/** A run's alternatives, as its token holds them. */
type Blocks = Extract<Token, { kind: 'variations' }>['blocks'];

/** What decides a fold: the moves to the current move, and the keys opened. */
interface Folding {
  readonly path: readonly RepertoireMove[];
  readonly openKeys: ReadonlySet<string>;
}

/** The half-moves a long first-level variation shows before "... N more" (R-261). */
const SHOWN_HALF_MOVES = 6;

/** A block's key: the moves to its first move. */
const blockKey = (block: readonly Token[]): string =>
  pathId(block[0]?.kind === 'move' ? block[0].path : []);

/** A run's key, its first block's. */
const runKey = (blocks: Blocks): string => blockKey(blocks[0] ?? []);

/**
 * The open keys, one prefix per kind, so a shortened first-level block and
 * a nested run never share one.
 */
const runOpenKey = (blocks: Blocks): string => `run:${runKey(blocks)}`;
const blockOpenKey = (block: readonly Token[]): string =>
  `block:${blockKey(block)}`;

/** The lines a run of variations holds: each block's, nested ones too. */
function lineCount(blocks: Blocks): number {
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
const runHolds = (blocks: Blocks, path: readonly RepertoireMove[]): boolean =>
  blocks.some(
    ([first]) => first?.kind === 'move' && startsWith(path, first.path),
  );

/**
 * Does `path` go through one of `tokens`: one of its moves, or into one of
 * its runs? Then the current move is among them.
 */
const tokensHold = (
  tokens: readonly Token[],
  path: readonly RepertoireMove[],
): boolean =>
  tokens.some((token) =>
    token.kind === 'move'
      ? startsWith(path, token.path)
      : runHolds(token.blocks, path),
  );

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
function shortened(block: readonly Token[]): ShortBlock {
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

/**
 * Is a run nested inside a variation (R-255) folded: not opened, and not
 * holding the current move, which it would then hide?
 */
const isFolded = (blocks: Blocks, folding: Folding): boolean =>
  !runHolds(blocks, folding.path) && !folding.openKeys.has(runOpenKey(blocks));

/** The badge of the folded run right after the token at `index`, if one is. */
function badgeAfter(
  tokens: readonly Token[],
  index: number,
  folding: Folding,
): BadgeItem | null {
  const next = tokens[index + 1];
  return next?.kind === 'variations' && isFolded(next.blocks, folding)
    ? { openKey: runOpenKey(next.blocks), lines: lineCount(next.blocks) }
    : null;
}

/**
 * A run's alternatives as blocks `depth` deep; off the main line (depth 0)
 * each is shortened (R-261).
 */
function blocksOf(
  blocks: Blocks,
  depth: number,
  folding: Folding,
): BlockItem[] {
  return blocks.map((block) => ({
    kind: 'block',
    key: blockKey(block),
    depth,
    items:
      depth === 0
        ? shortenedItems(block, folding)
        : tokenItems(block, depth + 1, folding),
  }));
}

/**
 * A first-level block (R-261): its first half-moves, then the rest behind
 * "... N more" until opened, with a fold control before it. With nothing
 * hidden, or the current move in the rest, no break: it reads as one line.
 */
function shortenedItems(
  block: readonly Token[],
  folding: Folding,
): InlineItem[] {
  const { shown, hidden, hiddenMoves } = shortened(block);
  if (hiddenMoves === 0 || tokensHold(hidden, folding.path))
    return tokenItems(block, 1, folding);
  const openKey = blockOpenKey(block);
  const head = tokenItems(shown, 1, folding);
  return folding.openKeys.has(openKey)
    ? [...head, { kind: 'fold', openKey }, ...tokenItems(hidden, 1, folding)]
    : [...head, { kind: 'more', openKey, hiddenMoves }];
}

/**
 * A nested run that shows (R-255): opened, its blocks after a fold
 * control; holding the current move, its blocks alone, as folding would
 * hide that move.
 */
function nestedRunItems(
  blocks: Blocks,
  depth: number,
  folding: Folding,
): InlineItem[] {
  const shown = blocksOf(blocks, depth, folding);
  return runHolds(blocks, folding.path)
    ? shown
    : [{ kind: 'fold', openKey: runOpenKey(blocks) }, ...shown];
}

/**
 * A variation's tokens inline, its own runs nested; a folded run is the
 * badge of the move before it.
 */
function tokenItems(
  tokens: readonly Token[],
  depth: number,
  folding: Folding,
): InlineItem[] {
  return tokens.flatMap((token, index): InlineItem[] => {
    if (token.kind === 'move')
      return [
        { kind: 'move', token, badge: badgeAfter(tokens, index, folding) },
      ];
    return isFolded(token.blocks, folding)
      ? []
      : nestedRunItems(token.blocks, depth, folding);
  });
}

/**
 * The items the move list writes for the main line's tokens (`lineTokens`
 * at the root), with the current move at the end of `path` and the open
 * keys the viewer toggled: the main line in stretches, each run of
 * variations between two (R-254). A run or a shortened block opens by
 * itself while it holds the current move.
 */
export function moveListLayout(
  tokens: readonly Token[],
  path: readonly RepertoireMove[],
  openKeys: ReadonlySet<string>,
): MainLineItem[] {
  const folding = { path, openKeys };
  const items: MainLineItem[] = [];
  // The stretch the main line's next move goes on, until a run breaks it.
  let stretch: MoveItem[] | null = null;
  for (const token of tokens) {
    if (token.kind === 'variations') {
      stretch = null;
      items.push({
        kind: 'run',
        key: runKey(token.blocks),
        blocks: blocksOf(token.blocks, 0, folding),
      });
      continue;
    }
    if (stretch === null) {
      stretch = [];
      items.push({ kind: 'stretch', key: pathId(token.path), moves: stretch });
    }
    stretch.push({ kind: 'move', token, badge: null });
  }
  return items;
}
