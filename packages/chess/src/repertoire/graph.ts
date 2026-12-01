/**
 * A repertoire as a position-keyed move graph (ruling Q27): moves are keyed by
 * the position they leave, so transpositions merge and a move is trained once.
 * Plain readonly values; every function here is pure.
 */

import { sideToMove } from '../position-key';

export type Side = 'white' | 'black';

/** The other side of the board. */
export const otherSide = (side: Side): Side =>
  side === 'white' ? 'black' : 'white';
export type MarkColor = 'G' | 'R' | 'Y' | 'B';
export interface Arrow {
  readonly from: string;
  readonly to: string;
  readonly color: MarkColor;
}
export interface Circle {
  readonly square: string;
  readonly color: MarkColor;
}

/** The arrows and circles drawn on a move. */
export interface Marks {
  readonly arrows: readonly Arrow[];
  readonly circles: readonly Circle[];
}

export type VariationNameSource =
  | { readonly kind: 'custom'; readonly name: string }
  | { readonly kind: 'eco'; readonly eco: string }
  | { readonly kind: 'header'; readonly name: string }
  | { readonly kind: 'index'; readonly number: number };

export interface Variation {
  readonly id: string;
  readonly rootKey: string;
  readonly intro: string | null;
  readonly nameSource: VariationNameSource;
}

export interface RepertoireMove {
  readonly from: string;
  readonly to: string;
  readonly san: string;
  readonly uci: string;
  readonly arrows: readonly Arrow[];
  readonly circles: readonly Circle[];
  /** The move's comment (R-102): part of the repertoire, exported with it. */
  readonly comment: string | null;
  /**
   * The move's NAGs (R-175), `$1` to `$255`, in file order without
   * duplicates; `nags.ts` gives the glyphs shown for them.
   */
  readonly nags: readonly number[];
  readonly variations: readonly string[];
}

export interface RepertoireGraph {
  readonly side: Side;
  readonly variations: readonly Variation[];
  readonly moves: readonly RepertoireMove[];
}

/** A new repertoire of `side`: no variations and no moves yet. */
export const emptyGraph = (side: Side): RepertoireGraph => ({
  side,
  variations: [],
  moves: [],
});

/** A move's identity; for a player move it is also its review key. */
export const moveKey = (fromKey: string, san: string): string =>
  `${fromKey}|${san}`;

/** A move key's parts: the position key and SAN, neither holding a `|`. */
export interface MoveKeyParts {
  readonly fromKey: string;
  readonly san: string;
}

/**
 * The position key and SAN of `key`, or null when `key` is not one `moveKey`
 * could have made (for example a bad stored row).
 */
export function parseMoveKey(key: string): MoveKeyParts | null {
  const [fromKey, san, ...rest] = key.split('|');
  return fromKey && san && rest.length === 0 ? { fromKey, san } : null;
}

/**
 * The position key and SAN of a key `moveKey` made. Anything else is a
 * programmer error and throws.
 */
export function splitMoveKey(key: string): MoveKeyParts {
  const parts = parseMoveKey(key);
  if (parts === null) throw new Error(`not a move key: ${key}`);
  return parts;
}

/** Whether `move` is played by the repertoire's side. */
export function isPlayerMove(
  graph: Pick<RepertoireGraph, 'side'>,
  move: Pick<RepertoireMove, 'from'>,
): boolean {
  return (sideToMove(move.from) === 'w') === (graph.side === 'white');
}

export function playerKeys(graph: RepertoireGraph): string[] {
  return graph.moves
    .filter((m) => isPlayerMove(graph, m))
    .map((m) => moveKey(m.from, m.san));
}

/**
 * Each move's NAGs by its move key, built once: none for a move the graph
 * does not have (one removed since).
 */
export function moveNags(
  graph: RepertoireGraph,
): (moveKey: string) => readonly number[] {
  const byKey = new Map(graph.moves.map((m) => [moveKey(m.from, m.san), m]));
  return (key) => byKey.get(key)?.nags ?? [];
}

/** The variation with this id, if the repertoire has one. */
export function variationOf(
  graph: RepertoireGraph,
  variationId: string,
): Variation | undefined {
  return graph.variations.find((c) => c.id === variationId);
}

/** A variation id: `c` and its number (`nextVariationId`); `variationIdSchema` reads one. */
export const VARIATION_ID = /^c([1-9]\d*)$/;

/** A variation id no variation of `variations` has: `c` and the next number. */
export function nextVariationId(
  variations: readonly Pick<Variation, 'id'>[],
): string {
  const used = variations.map((c) => Number(VARIATION_ID.exec(c.id)?.[1] ?? 0));
  return `c${String(Math.max(0, ...used) + 1)}`;
}

/** The number a new "Variation N" takes: past every variation and every number used. */
export function nextVariationNumber(variations: readonly Variation[]): number {
  const numbers = variations.flatMap((c) =>
    c.nameSource.kind === 'index' ? [c.nameSource.number] : [],
  );
  return Math.max(variations.length, ...numbers) + 1;
}
