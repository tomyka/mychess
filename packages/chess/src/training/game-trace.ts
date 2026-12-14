/**
 * A real game read for training (R-315, R-24): its trace, the positions
 * where it was the Player's move (by position key, Q27, so transpositions
 * meet) and the move they played there, and the first mistake the trace
 * shows against the Player's repertoires. The trace does not depend on any
 * repertoire, so it is worked out once per game and stored.
 */
import { Chess } from 'chess.js';
import { positionKey } from '../position-key';
import { moveKey, type Side } from '../repertoire/graph';
import { heldMoves } from './queue';
import type { TrainingRepertoire } from './scope';

/** One position of a game where it was the Player's move. */
export interface TracePosition {
  readonly key: string;
  /** The move the Player played there; null where the game ended. */
  readonly san: string | null;
}

/** A game's positions where it was the Player's move, in game order. */
export type GameTrace = readonly TracePosition[];

/**
 * The most positions a trace keeps: the first 30 moves of the Player, far
 * deeper than an opening repertoire goes.
 */
export const TRACE_POSITIONS_MAX = 30;

const sideLetter = (side: Side): 'w' | 'b' => (side === 'white' ? 'w' : 'b');

/** The move `san` played in `chess`, or false when it is not legal. */
function played(chess: Chess, san: string): boolean {
  try {
    chess.move(san);
    return true;
  } catch {
    return false;
  }
}

/**
 * The trace of a game's main line `moves` for the Player of `side`: each
 * position where it was their move, with the move played, up to
 * TRACE_POSITIONS_MAX. Stops at a move that is not legal (a stored game was
 * replayed once, so this is only a guard).
 */
export function gameTrace(moves: readonly string[], side: Side): GameTrace {
  const chess = new Chess();
  const trace: TracePosition[] = [];
  const own = sideLetter(side);
  for (let ply = 0; ply <= moves.length; ply += 1) {
    const san = moves[ply] ?? null;
    if (chess.turn() === own) {
      trace.push({ key: positionKey(chess.fen()), san });
      if (trace.length === TRACE_POSITIONS_MAX) return trace;
    }
    if (san === null || !played(chess, san)) return trace;
  }
  return trace;
}

/** The moves the Player's repertoires give, by position key. */
export type Cover = ReadonlyMap<string, ReadonlySet<string>>;

/**
 * The moves the repertoires of `side` that are not paused hold for the
 * Player, by position: what a game of that side is checked against.
 */
export function coverOf(
  repertoires: readonly TrainingRepertoire[],
  side: Side,
): Cover {
  const bySide = repertoires.filter((r) => r.graph.side === side);
  const out = new Map<string, Set<string>>();
  for (const { fromKey, san } of heldMoves(bySide)) {
    const sans = out.get(fromKey) ?? new Set<string>();
    sans.add(san);
    out.set(fromKey, sans);
  }
  return out;
}

/** A game's first mistake: where, what was played, and the repertoire's moves. */
export interface GameMistake {
  readonly fromKey: string;
  readonly played: string;
  /** The move keys of the repertoire moves at `fromKey`. */
  readonly expected: readonly string[];
}

/**
 * The first position of `trace` the cover holds where the Player played
 * none of its moves; null when there is none. Positions the cover does not
 * hold are passed over, so the opponent leaving the book is no mistake
 * (R-57) and a transposition back into the repertoire is checked; only the
 * first mistake counts.
 */
export function firstMistake(
  trace: GameTrace,
  covered: Cover,
): GameMistake | null {
  for (const { key, san } of trace) {
    const sans = covered.get(key);
    if (sans === undefined || san === null || sans.has(san)) continue;
    return {
      fromKey: key,
      played: san,
      expected: [...sans].map((s) => moveKey(key, s)),
    };
  }
  return null;
}
