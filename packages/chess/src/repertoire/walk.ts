/**
 * Every walk over a variation of the move graph (ADR-0003): its lines, its main
 * line, and the walk that takes each move once (the daily queue's line order,
 * PGN export's sidelines). A variation is a grouping over the repertoire's
 * moves, so a walk follows only the moves the variation holds, and children in
 * insertion order: the first-inserted move at a position is its main move.
 *
 * One repetition rule holds for every walk: a move onto a position already on
 * the current path is that path's last move. It is kept, so no walk loses a
 * move, and it is not followed, so no walk loops. The walk that takes each
 * move once also stops at a position it has already walked from (a
 * transposition), so it costs the variation's size, not its number of lines.
 */
import {
  variationOf,
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from './graph';

/** A move of the walk that takes each move once, with the moves it continues into. */
export interface WalkedMove {
  readonly move: RepertoireMove;
  /** Empty when the move lands on a position the walk already walked from. */
  readonly next: readonly WalkedMove[];
  /**
   * The line stops here only because the variation goes on from this move's
   * position elsewhere in the walk (a Transposition, #331): it has no
   * `next`, yet the variation has moves from its position. A plain leaf, with
   * no moves from its position, does not transpose.
   */
  readonly transposes: boolean;
}

/** The walks over one variation. */
export interface VariationWalk {
  /**
   * Every line from the root to a leaf, or to a move back onto the line. It
   * enumerates every path, so a variation with many transpositions yields
   * exponentially many lines; there is no cap yet.
   */
  lines(): RepertoireMove[][];
  /** The first child at each position: `lines()[0]`, walked in linear time. */
  mainLine(): RepertoireMove[];
  /**
   * Each move the root reaches once, depth first: the first child's whole
   * subtree before the next child. A move into a position already walked
   * from has no `next`.
   */
  tree(): WalkedMove[];
  /** `tree()` in order (each move before its `next`): the variation's line order. */
  moves(): RepertoireMove[];
  /**
   * Every root-to-leaf path of `tree()`, depth first: each tree move once per
   * path through it, so a path through a transposition ends there.
   */
  paths(): RepertoireMove[][];
}

/** The variation's children of `key`, in insertion order. */
export type Children = (key: string) => readonly RepertoireMove[];

const NO_WALK: VariationWalk = {
  lines: () => [],
  mainLine: () => [],
  tree: () => [],
  moves: () => [],
  paths: () => [],
};

function indexByPosition(
  graph: RepertoireGraph,
): ReadonlyMap<string, readonly RepertoireMove[]> {
  const index = new Map<string, RepertoireMove[]>();
  for (const move of graph.moves) {
    const siblings = index.get(move.from);
    if (siblings === undefined) index.set(move.from, [move]);
    else siblings.push(move);
  }
  return index;
}

/** A variation's children: the repertoire's moves from a position, filtered by variation. */
function childrenIn(
  index: ReadonlyMap<string, readonly RepertoireMove[]>,
  variationId: string,
): Children {
  return (key) =>
    (index.get(key) ?? []).filter((m) => m.variations.includes(variationId));
}

/** A line being extended, or a finished one when `done`. */
interface Path {
  readonly key: string;
  readonly moves: RepertoireMove[];
  readonly onPath: ReadonlySet<string>;
  readonly done: boolean;
}

/**
 * The repetition rule every walk shares: a move onto a position already on
 * the path is the path's last move.
 */
const endsLine = (onPath: ReadonlySet<string>, move: RepertoireMove): boolean =>
  onPath.has(move.to);

function extend(path: Path, move: RepertoireMove): Path {
  return {
    key: move.to,
    moves: [...path.moves, move],
    onPath: new Set([...path.onPath, move.to]),
    done: endsLine(path.onPath, move),
  };
}

function linesFrom(rootKey: string, children: Children): RepertoireMove[][] {
  const out: RepertoireMove[][] = [];
  const stack: Path[] = [
    { key: rootKey, moves: [], onPath: new Set([rootKey]), done: false },
  ];
  for (let path = stack.pop(); path !== undefined; path = stack.pop()) {
    const next = path.done ? [] : children(path.key);
    if (next.length === 0 && path.moves.length > 0) out.push(path.moves);
    for (const move of [...next].reverse()) stack.push(extend(path, move));
  }
  return out;
}

function mainLineFrom(rootKey: string, children: Children): RepertoireMove[] {
  const line: RepertoireMove[] = [];
  const onPath = new Set([rootKey]);
  for (let key = rootKey; ;) {
    const [first] = children(key);
    if (first === undefined) return line;
    line.push(first);
    if (endsLine(onPath, first)) return line;
    onPath.add(first.to);
    key = first.to;
  }
}

interface Walked {
  readonly tree: WalkedMove[];
  readonly moves: RepertoireMove[];
}

/** A move waiting to be walked, and the list it joins once walked. */
interface Pending {
  readonly move: RepertoireMove;
  readonly into: WalkedMove[];
}

const pending = (moves: readonly RepertoireMove[], into: WalkedMove[]) =>
  moves.map((move): Pending => ({ move, into })).reverse();

/**
 * Depth first with an explicit stack, so a long line cannot overflow the call
 * stack. A position is walked from once: the root, then each position the
 * first move into it reaches.
 */
function walkOnce(rootKey: string, children: Children): Walked {
  const tree: WalkedMove[] = [];
  const moves: RepertoireMove[] = [];
  const walked = new Set([rootKey]);
  const stack = pending(children(rootKey), tree);
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    const next: WalkedMove[] = [];
    const from = children(top.move.to);
    const transposes = walked.has(top.move.to) && from.length > 0;
    top.into.push({ move: top.move, next, transposes });
    moves.push(top.move);
    if (!walked.has(top.move.to)) {
      walked.add(top.move.to);
      stack.push(...pending(from, next));
    }
  }
  return { tree, moves };
}

/** A tree move, and the path from the root to just before it. */
interface PathFrame {
  readonly walked: WalkedMove;
  readonly before: readonly RepertoireMove[];
}

const framesOf = (
  next: readonly WalkedMove[],
  before: readonly RepertoireMove[],
): PathFrame[] =>
  next.map((walked): PathFrame => ({ walked, before })).reverse();

/** Every root-to-leaf path of a walk tree, depth first, on a stack. */
function treePaths(tree: readonly WalkedMove[]): RepertoireMove[][] {
  const out: RepertoireMove[][] = [];
  const stack = framesOf(tree, []);
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    const { move, next } = top.walked;
    const path = [...top.before, move];
    if (next.length === 0) out.push(path);
    stack.push(...framesOf(next, path));
  }
  return out;
}

function walkFrom(rootKey: string, children: Children): VariationWalk {
  let walked: Walked | undefined;
  let paths: RepertoireMove[][] | undefined;
  const once = (): Walked => (walked ??= walkOnce(rootKey, children));
  return {
    lines: () => linesFrom(rootKey, children),
    mainLine: () => mainLineFrom(rootKey, children),
    tree: () => once().tree,
    moves: () => once().moves,
    paths: () => (paths ??= treePaths(once().tree)),
  };
}

/**
 * The walks of each variation of `graph`. The position index is built once for
 * the whole repertoire, so walking every variation costs about the graph's size.
 * An unknown variation has no moves.
 */
export function variationWalks(
  graph: RepertoireGraph,
): (variationId: string) => VariationWalk {
  const index = indexByPosition(graph);
  return (variationId) => {
    const variation = variationOf(graph, variationId);
    if (variation === undefined) return NO_WALK;
    return walkFrom(variation.rootKey, childrenIn(index, variationId));
  };
}

/** Every line of a variation from its root (see `VariationWalk.lines`). */
export function lines(
  graph: RepertoireGraph,
  variationId: string,
): RepertoireMove[][] {
  return variationWalks(graph)(variationId).lines();
}

/** A variation's main line (see `VariationWalk.mainLine`). */
export function mainLine(
  graph: RepertoireGraph,
  variationId: string,
): RepertoireMove[] {
  return variationWalks(graph)(variationId).mainLine();
}

/**
 * A variation's children of each position, in insertion order, with the
 * position index built once for the whole repertoire.
 */
export function variationChildren(
  graph: RepertoireGraph,
): (variationId: string) => Children {
  const index = indexByPosition(graph);
  return (variationId) => childrenIn(index, variationId);
}

/** The move list's shape: see `VariationWalk.tree`. */
export function variationTree(
  graph: RepertoireGraph,
  variationId: string,
): WalkedMove[] {
  return variationWalks(graph)(variationId).tree();
}

/**
 * How many half-moves after the variation's root each of its moves is played,
 * by move key: its depth in `variationTree`, so the move list's numbering.
 * After a transposition that is the depth along the first path the walk took
 * into the position, not the shortest one. Keys are in the walk's order; an
 * unknown variation has none.
 */
export function variationPlies(
  graph: RepertoireGraph,
  variationId: string,
): ReadonlyMap<string, number> {
  const plies = new Map<string, number>();
  for (const path of variationWalks(graph)(variationId).paths()) {
    path.forEach((move, ply) => {
      const key = moveKey(move.from, move.san);
      if (!plies.has(key)) plies.set(key, ply);
    });
  }
  return plies;
}
