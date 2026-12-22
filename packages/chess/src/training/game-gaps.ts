/**
 * A repertoire's gaps from the Player's own games (R-323): the opponent
 * moves that left the repertoire where it had prepared the position. A gap
 * is an opponent move played at a position the game reached with the
 * Player's own move from this repertoire, where the repertoire holds at
 * least one opponent reply but not the one played. A position with no
 * reply is the end of a prepared line, not a gap. Only a game's first gap
 * counts, and nothing from its Player mistake on (R-318): after it the game
 * is out of book by the Player's own doing. Positions are keyed (Q27), so a
 * transposition reaches the same gap.
 *
 * A trace keeps only the Player-to-move positions (`gameTrace`); the
 * opponent's move is the one between two of them. When the next position is
 * one the repertoire's replies lead to, the game stayed in book; otherwise
 * the move is recovered by replaying the legal replies (chess.js), which
 * only happens at a gap.
 */
import { legalMoves, positionAfterMove } from '../legal-moves';
import {
  isPlayerMove,
  moveKey,
  type RepertoireGraph,
} from '../repertoire/graph';
import type { GameTrace } from './game-trace';
import { linesTo, type LineTo } from './line-to';

/** A game's Player mistake (R-318): where, and the move the Player played. */
export interface GapMistake {
  readonly fromKey: string;
  readonly played: string;
}

/** An Imported game of the repertoire's side, as the gaps read it. */
export interface GapGame {
  readonly id: string;
  readonly playedAt: Date;
  readonly trace: GameTrace;
  /** Its Player mistake now (R-318); null when it has none. */
  readonly mistake: GapMistake | null;
}

/** One gap: a position and the opponent move played there, with its games. */
export interface GameGap {
  /** The position the opponent moved from: the repertoire has replies there. */
  readonly fromKey: string;
  /** The opponent move played, which the repertoire does not hold there. */
  readonly san: string;
  /** How many games it was the first gap of. */
  readonly games: number;
  readonly lastPlayedAt: Date;
  /** The most recent of those games. */
  readonly lastGameId: string;
}

/** What of the repertoire a game is checked against. */
interface Book {
  /** The position each own move leads to, by its move key. */
  readonly own: ReadonlyMap<string, string>;
  /** The positions the opponent replies lead to, by the position they leave. */
  readonly replies: ReadonlyMap<string, ReadonlySet<string>>;
}

function bookOf(graph: RepertoireGraph): Book {
  const own = new Map<string, string>();
  const replies = new Map<string, Set<string>>();
  for (const move of graph.moves) {
    if (isPlayerMove(graph, move)) {
      own.set(moveKey(move.from, move.san), move.to);
      continue;
    }
    const targets = replies.get(move.from) ?? new Set<string>();
    targets.add(move.to);
    replies.set(move.from, targets);
  }
  return { own, replies };
}

/** The legal move from `from` that leads to `to`, or null when none does. */
function moveBetween(from: string, to: string): string | null {
  const move = legalMoves(from).find((m) => positionAfterMove(from, m) === to);
  return move?.san ?? null;
}

/** A gap found in one game: the position and the opponent move. */
interface Found {
  readonly fromKey: string;
  readonly san: string;
}

/**
 * The gap the opponent's move from `at` (reached by an own repertoire move)
 * to `next` (the Player's next position) makes, or null: none at a leaf,
 * none when the move is a prepared reply.
 */
function gapAt(book: Book, at: string, next: string): Found | null {
  const replies = book.replies.get(at);
  if (replies === undefined || replies.has(next)) return null;
  const san = moveBetween(at, next);
  return san === null ? null : { fromKey: at, san };
}

const isMistake = (
  mistake: GapMistake | null,
  key: string,
  san: string,
): boolean => mistake?.fromKey === key && mistake.played === san;

/** The game's first gap, before its Player mistake; null when it has none. */
function firstGap(book: Book, game: GapGame): Found | null {
  const { trace } = game;
  for (const [step, { key, san }] of trace.entries()) {
    const next = trace[step + 1]?.key;
    if (san === null || next === undefined) return null;
    if (isMistake(game.mistake, key, san)) return null;
    const at = book.own.get(moveKey(key, san));
    const found = at === undefined ? null : gapAt(book, at, next);
    if (found !== null) return found;
  }
  return null;
}

/** Whether game `a` is more recent than `b`: by time, then by id. */
const later = (
  a: Pick<GapGame, 'id' | 'playedAt'>,
  b: Pick<GameGap, 'lastGameId' | 'lastPlayedAt'>,
): boolean =>
  a.playedAt.getTime() > b.lastPlayedAt.getTime() ||
  (a.playedAt.getTime() === b.lastPlayedAt.getTime() && a.id > b.lastGameId);

/** `gap` with one more game, `game`. */
function counted(
  gap: GameGap | undefined,
  game: GapGame,
  found: Found,
): GameGap {
  if (gap === undefined)
    return {
      ...found,
      games: 1,
      lastPlayedAt: game.playedAt,
      lastGameId: game.id,
    };
  return later(game, gap)
    ? {
        ...gap,
        games: gap.games + 1,
        lastPlayedAt: game.playedAt,
        lastGameId: game.id,
      }
    : { ...gap, games: gap.games + 1 };
}

/** Most games first, then the most recent game, then by position and move. */
const byRank = (a: GameGap, b: GameGap): number =>
  b.games - a.games ||
  b.lastPlayedAt.getTime() - a.lastPlayedAt.getTime() ||
  moveKey(a.fromKey, a.san).localeCompare(moveKey(b.fromKey, b.san));

/**
 * The repertoire's gaps from `games` (the Player's Imported games of its
 * side, R-296), each game's first gap only, ranked: most games first, then
 * the most recent game (R-323).
 */
export function gameGaps(
  graph: RepertoireGraph,
  games: readonly GapGame[],
): GameGap[] {
  const book = bookOf(graph);
  const gaps = new Map<string, GameGap>();
  for (const game of games) {
    const found = firstGap(book, game);
    if (found === null) continue;
    const key = moveKey(found.fromKey, found.san);
    gaps.set(key, counted(gaps.get(key), game, found));
  }
  return [...gaps.values()].sort(byRank);
}

/**
 * The line to each gap position in `graph`, built once: the line (`linesTo`)
 * to an own move that leads there, in the first variation that has one; null for a
 * position no own move of the graph leads to (one edited away since).
 */
export function gapLines(
  graph: RepertoireGraph,
): (fromKey: string) => LineTo | null {
  const lines = linesTo(graph);
  const byPosition = new Map<string, LineTo>();
  for (const move of graph.moves) {
    const line = lines.get(moveKey(move.from, move.san));
    const known = byPosition.get(move.to);
    if (!isPlayerMove(graph, move) || line === undefined) continue;
    if (known === undefined || earlier(graph, line, known))
      byPosition.set(move.to, line);
  }
  return (fromKey) => byPosition.get(fromKey) ?? null;
}

/** Whether `a` is in an earlier variation than `b`. */
function earlier(graph: RepertoireGraph, a: LineTo, b: LineTo): boolean {
  const order = (line: LineTo) =>
    graph.variations.findIndex((v) => v.id === line.variationId);
  return order(a) < order(b);
}
