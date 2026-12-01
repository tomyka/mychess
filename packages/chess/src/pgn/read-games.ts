/**
 * Reads PGN text as separate games to keep (My games, #434): each game's
 * own text, tag pairs and main-line moves. Like the repertoire import it is
 * lenient: a game that cannot be used is listed with its reason and the rest
 * are read; the text is refused only over the upload limits (R-66) or when no
 * game is usable.
 */
import { DEFAULT_POSITION } from 'chess.js';
import { ok, refuse, type Result } from '../result';
import { chunks } from './chunks';
import type { ImportRefusal, Skipped } from './import-pgn';
import { checkLimits, PGN_LIMITS } from './limits';
import { replay, type ReplayedMove } from './replay';
import { splitGames, type PgnHeaders } from './split-games';
import { tokenize } from './tokenize';

/** A game of the text that can be kept. */
export interface ReadGame {
  /** Its 1-based number among the text's games. */
  readonly game: number;
  /** The game's own text, trimmed. */
  readonly pgn: string;
  readonly headers: PgnHeaders;
  /** The main line in SAN, sidelines left out. */
  readonly moves: readonly string[];
}

/**
 * A game left out: for one of the repertoire import's reasons for a game, or
 * because it starts from a custom position (the viewer assumes the standard
 * start). Each reason is a message-catalogue key.
 */
export type GameSkipped =
  | Exclude<Skipped, { readonly reason: 'pgn.secondAnswer' }>
  | { readonly game: number; readonly reason: 'game.customStart' };

export interface ReadGames {
  readonly games: readonly ReadGame[];
  readonly skipped: readonly GameSkipped[];
}

type Read = Result<ReadGame, GameSkipped>;

const skip = (
  game: number,
  reason: 'pgn.unreadable' | 'pgn.noMoves' | 'game.customStart',
): Read => ({ ok: false, refusal: { game, reason } });

/**
 * The main line of replayed moves: from the root, the first move with each
 * parent. A sideline's first move shares its parent with the main move it
 * replaces and comes after it, so the first is always the main one.
 */
function mainLine(moves: readonly ReplayedMove[]): string[] {
  const line: string[] = [];
  let parent: number | null = null;
  for (;;) {
    const at: number = moves.findIndex((m) => m.parent === parent);
    const move = moves[at];
    if (move === undefined) return line;
    line.push(move.san);
    parent = at;
  }
}

const startsFromTheStandardPosition = (headers: PgnHeaders): boolean => {
  const fen = headers['FEN']?.trim();
  return fen === undefined || fen === DEFAULT_POSITION;
};

function readChunk(text: string, game: number): Read {
  const tokens = tokenize(text);
  if (!tokens.ok) return skip(game, 'pgn.unreadable');
  const raw = splitGames(tokens.value);
  const [only] = raw;
  // A chunk that holds several games has no single text to keep.
  if (raw.length !== 1 || only === undefined) {
    return skip(game, 'pgn.unreadable');
  }
  if (!startsFromTheStandardPosition(only.headers)) {
    return skip(game, 'game.customStart');
  }
  const movetext = replay(DEFAULT_POSITION, only.body);
  if (!movetext.ok) {
    return { ok: false, refusal: { game, ...movetext.refusal } };
  }
  const moves = mainLine(movetext.value.moves);
  if (moves.length === 0) return skip(game, 'pgn.noMoves');
  return ok({ game, pgn: text.trim(), headers: only.headers, moves });
}

/** Reads `text`'s games; refused over the limits or with no usable game. */
export function readGames(text: string): Result<ReadGames, ImportRefusal> {
  const limits = checkLimits(text);
  if (!limits.ok) return limits;
  const pieces = chunks(text).filter((piece) => piece.trim() !== '');
  if (pieces.length > PGN_LIMITS.games) {
    return refuse('pgn.tooManyGames', { limit: PGN_LIMITS.games });
  }
  const read = pieces.map((piece, i) => readChunk(piece, i + 1));
  const games = read.flatMap((r) => (r.ok ? [r.value] : []));
  const skipped = read.flatMap((r) => (r.ok ? [] : [r.refusal]));
  if (games.length === 0) return refuse('pgn.noValidGames');
  return ok({ games, skipped });
}
