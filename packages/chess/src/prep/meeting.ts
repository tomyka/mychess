/**
 * Where the Player's lines meet an opponent's opening (R-326): the meeting
 * point. The taxonomy entry's line is walked from the start position by
 * position key, so transpositions count, through the union of the Player's
 * repertoires of one side, own and assigned, not paused. The meeting point
 * is the deepest position on it those repertoires reach.
 */
import { Chess } from 'chess.js';
import type { EcoEntry } from '../openings/data/eco';
import { positionKey, sideToMove, START_KEY } from '../position-key';
import type { Side } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import type { TrainingRepertoire } from '../training/scope';

/** A variation of one of the Player's repertoires. */
export interface VariationRef {
  readonly repertoireId: string;
  readonly variationId: string;
}

/**
 * A variation and every position its lines reach with moves: each position
 * a move of it is played from or lands on. Its root counts only when it has
 * a move from it, so an empty variation (new, or emptied by an edit) reaches
 * nothing (#527).
 */
interface HeldVariation extends VariationRef {
  readonly positions: ReadonlySet<string>;
}

/** The Player's repertoires of one side that train, and what they reach. */
export interface SideLines {
  readonly side: Side;
  /** The repertoires of `side` that are not paused (R-46), in the order given. */
  readonly repertoires: readonly TrainingRepertoire[];
  /** Each variation of them, in repertoire then variation order. */
  readonly variations: readonly HeldVariation[];
  /**
   * Every position any of them reaches with moves; empty when none of them
   * has a move: the Player has no repertoire of `side`.
   */
  readonly positions: ReadonlySet<string>;
}

function heldVariations(repertoire: TrainingRepertoire): HeldVariation[] {
  const walks = variationWalks(repertoire.graph);
  return repertoire.graph.variations.map(({ id }) => ({
    repertoireId: repertoire.id,
    variationId: id,
    positions: new Set(
      walks(id)
        .moves()
        .flatMap((m) => [m.from, m.to]),
    ),
  }));
}

/** The lines of the Player's repertoires of `side` that are not paused. */
export function sideLines(
  repertoires: readonly TrainingRepertoire[],
  side: Side,
): SideLines {
  const bySide = repertoires.filter((r) => r.graph.side === side && !r.paused);
  const variations = bySide.flatMap(heldVariations);
  const positions = new Set(variations.flatMap((v) => [...v.positions]));
  return { side, repertoires: bySide, variations, positions };
}

/** The variations of `lines` that reach any of `keys`, in their order. */
export const variationsReaching = (
  lines: SideLines,
  keys: ReadonlySet<string>,
): VariationRef[] =>
  lines.variations
    .filter((v) => [...keys].some((key) => v.positions.has(key)))
    .map(({ repertoireId, variationId }) => ({ repertoireId, variationId }));

/** The opponent's move the Player has no reply to, for display. */
export interface PrepMove {
  readonly san: string;
  /** Half-moves before it from the start: 0 is White's first move. */
  readonly ply: number;
  /** The entry's moves from the start up to and including this one. */
  readonly line: readonly string[];
}

/**
 * Where the Player's lines meet an entry. Prepared: the walk stops where
 * the Player is to move (their own choice may leave the entry) or at the
 * entry's end. No line: the Player holds no move into the entry's next
 * position, `move`, from `key`. Not met: the Player of White's own first
 * move leaves the entry at the start, so the opponent's opening never
 * arises in their games (lead decision, #523; kept by the owner,
 * 2026-12-29). No repertoire: no repertoire of the side has a move (#527).
 */
export type Meeting =
  | { readonly kind: 'prepared'; readonly key: string }
  | { readonly kind: 'notMet' }
  | { readonly kind: 'noRepertoire' }
  | {
      readonly kind: 'noLine';
      readonly key: string;
      readonly move: PrepMove;
    };

/** The positions of `moves` from the start, the start first. */
function lineKeys(moves: readonly string[]): string[] {
  const chess = new Chess();
  return [
    START_KEY,
    ...moves.map((san) => {
      chess.move(san);
      return positionKey(chess.fen());
    }),
  ];
}

/** The deepest of `keys` that `positions` holds; the start when none is. */
function deepest(
  keys: readonly string[],
  positions: ReadonlySet<string>,
): { readonly at: number; readonly key: string; readonly held: boolean } {
  let found = { at: 0, key: START_KEY, held: false };
  keys.forEach((key, at) => {
    if (positions.has(key)) found = { at, key, held: true };
  });
  return found;
}

const SIDE_LETTER: Readonly<Record<Side, 'w' | 'b'>> = {
  white: 'w',
  black: 'b',
};

/**
 * The meeting point of `entry` with the Player's `lines` (see `Meeting`).
 * No repertoire when the lines reach no position (no move at all).
 * Otherwise the walk takes the deepest position along the entry the lines
 * reach with moves. Reached where the Player is to move: prepared, but at
 * the start (a White repertoire with moves from it, none the entry's first
 * move) not met. Reached where the opponent is to move: no line at the
 * entry's next move. None reached (lines rooted elsewhere, such as a White
 * repertoire starting after 1. e4 against 1. d4): no line at the start,
 * naming the entry's first move, the first whose position is not reached;
 * for White that is their own move, not met only when it is held.
 */
export function meetingPoint(entry: EcoEntry, lines: SideLines): Meeting {
  if (lines.positions.size === 0) return { kind: 'noRepertoire' };
  const { at, key, held } = deepest(lineKeys(entry.moves), lines.positions);
  const san = entry.moves[at];
  const ownMove = sideToMove(key) === SIDE_LETTER[lines.side];
  if (san === undefined) return { kind: 'prepared', key };
  if (ownMove && held) {
    return at === 0 ? { kind: 'notMet' } : { kind: 'prepared', key };
  }
  const move = { san, ply: at, line: entry.moves.slice(0, at + 1) };
  return { kind: 'noLine', key, move };
}
