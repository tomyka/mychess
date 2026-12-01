/**
 * Reads PGN text as separate games to keep (My games, #434): each game's
 * own text, tag pairs and main-line moves. Like the repertoire import it is
 * lenient: a game that cannot be used is listed with its reason and the rest
 * are read; the text is refused only over the upload limits (R-66) or when no
 * game is usable.
 */
import { DEFAULT_POSITION } from 'chess.js';
import { ok, refuse, type Result } from '../result';
import { checkLimits, PGN_LIMITS } from './limits';
import { replay, type ReplayedMove, type ReplayRefusal } from './replay';
import type { ImportRefusal, Skipped } from './skipped';
import type { PgnHeaders, RawGame } from './split-games';
import { textChunks, type TextChunk } from './text-games';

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

/**
 * The one game a chunk holds. A chunk that is unreadable or holds several
 * games has no single game, so no single text to keep.
 */
function onlyGame(chunk: TextChunk): RawGame | null {
  if (!chunk.games.ok) return null;
  const [only] = chunk.games.value;
  return chunk.games.value.length === 1 && only !== undefined ? only : null;
}

function readOneGame(chunk: TextChunk, game: number): Read {
  const only = onlyGame(chunk);
  if (only === null) return skip(game, 'pgn.unreadable');
  if (!startsFromTheStandardPosition(only.headers)) {
    return skip(game, 'game.customStart');
  }
  const movetext = replay(DEFAULT_POSITION, only.body);
  if (!movetext.ok) {
    return { ok: false, refusal: { game, ...movetext.refusal } };
  }
  const moves = mainLine(movetext.value.moves);
  if (moves.length === 0) return skip(game, 'pgn.noMoves');
  const pgn = chunk.text.trim();
  return ok({ game, pgn, headers: only.headers, moves });
}

/**
 * The one game `text` holds, or why it is skipped, numbered `game`. No upload
 * limits are applied: the caller checks the size. Text that is blank or holds
 * several games is `pgn.unreadable`.
 */
export function readSingleGame(
  text: string,
  game: number,
): Result<ReadGame, GameSkipped> {
  const found = textChunks(text);
  const [first] = found;
  if (found.length !== 1 || first === undefined) {
    return skip(game, 'pgn.unreadable');
  }
  return readOneGame(first, game);
}

/** Why a stored game's main line could not be read. */
export type StoredRefusal =
  { readonly reason: 'pgn.unreadable' } | ReplayRefusal;

/**
 * The main line of one stored game, in SAN. The upload limits are not applied:
 * the game was read (and so limited) when it was added, and the text is
 * trusted. Refused when the text is not exactly one readable game that
 * replays from the standard start, which a stored game always is, so a caller
 * may treat a refusal as a guard.
 */
export function storedMainLine(pgn: string): Result<string[], StoredRefusal> {
  const found = textChunks(pgn);
  const [first] = found;
  const only =
    found.length === 1 && first !== undefined ? onlyGame(first) : null;
  if (only === null) return refuse('pgn.unreadable');
  const movetext = replay(DEFAULT_POSITION, only.body);
  if (!movetext.ok) return movetext;
  return ok(mainLine(movetext.value.moves));
}

/** Reads `text`'s games; refused over the limits or with no usable game. */
export function readGames(text: string): Result<ReadGames, ImportRefusal> {
  const limits = checkLimits(text);
  if (!limits.ok) return limits;
  const pieces = textChunks(text);
  if (pieces.length > PGN_LIMITS.games) {
    return refuse('pgn.tooManyGames', { limit: PGN_LIMITS.games });
  }
  const read = pieces.map((piece, i) => readOneGame(piece, i + 1));
  const games = read.flatMap((r) => (r.ok ? [r.value] : []));
  const skipped = read.flatMap((r) => (r.ok ? [] : [r.refusal]));
  if (games.length === 0) return refuse('pgn.noValidGames');
  return ok({ games, skipped });
}
