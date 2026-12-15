/**
 * What a Player's real games say matters (R-315): each game weighs by its
 * age (a 90-day half-life), a move by the weighted count of the games that
 * showed a mistake on it, a position by the weighted count of the games that
 * reached it on the Player's move. The review queue and the learning order
 * read this priority; without games it is empty and changes nothing.
 */
import { splitMoveKey } from '../repertoire/graph';
import { DAY_MS } from './schedule';

/** A game's weight halves every 90 days (lead default, R-315). */
export const GAME_HALF_LIFE_DAYS = 90;

/** The weight, 0 to 1, of a game played at `playedAt` as of `now`; a later game weighs 1. */
export const gameWeight = (playedAt: Date, now: Date): number =>
  0.5 **
  (Math.max(0, now.getTime() - playedAt.getTime()) /
    DAY_MS /
    GAME_HALF_LIFE_DAYS);

/** How many games played at one time count for one key (a position or a move). */
export interface GameCount {
  readonly key: string;
  readonly playedAt: Date;
  readonly games: number;
}

/** Each key's games, each weighed by its time (`gameWeight`), summed. */
export function weightedCounts(
  rows: readonly GameCount[],
  now: Date,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const { key, playedAt, games } of rows)
    out.set(key, (out.get(key) ?? 0) + games * gameWeight(playedAt, now));
  return out;
}

/** What a Player's games say of their moves, recency-weighted (R-315). */
export interface ReviewPriority {
  /** Real-game mistakes by the repertoire move's key. */
  readonly mistakes: ReadonlyMap<string, number>;
  /** Games that reached a position on the Player's move, by position key. */
  readonly frequency: ReadonlyMap<string, number>;
}

/** No games: the order is R-300's. */
export const NO_PRIORITY: ReviewPriority = {
  mistakes: new Map(),
  frequency: new Map(),
};

/** Where a due move stands in R-315's order: its group, then its weight in it. */
export interface PriorityRank {
  /** 0: a real-game mistake; 1: its position came up; 2: never reached. */
  readonly group: 0 | 1 | 2;
  /** The weighted mistakes (group 0) or games (group 1); 0 in group 2. */
  readonly weight: number;
}

/** The rank of the move `key` (a player move key) under `priority`. */
export function priorityRank(
  priority: ReviewPriority,
  key: string,
): PriorityRank {
  const mistakes = priority.mistakes.get(key) ?? 0;
  if (mistakes > 0) return { group: 0, weight: mistakes };
  const games = priority.frequency.get(splitMoveKey(key).fromKey) ?? 0;
  return games > 0 ? { group: 1, weight: games } : { group: 2, weight: 0 };
}

/** Whether the move `key` comes from the Player's games: a mistake or a position reached. */
export const fromGames = (priority: ReviewPriority, key: string): boolean =>
  priorityRank(priority, key).group < 2;

/** Orders ranks: the lower group first, then the heavier. */
export const byRank = (a: PriorityRank, b: PriorityRank): number =>
  a.group - b.group || b.weight - a.weight;

/**
 * The weight of a set of player moves (a variation's own moves) in the
 * Player's games: the games of each distinct position they start from, and
 * the mistakes on them, so a mistake on a move not yet learned raises its
 * variation (R-315).
 */
export function movesWeight(
  priority: ReviewPriority,
  keys: readonly string[],
): number {
  const positions = new Set(keys.map((key) => splitMoveKey(key).fromKey));
  let weight = 0;
  for (const position of positions)
    weight += priority.frequency.get(position) ?? 0;
  for (const key of keys) weight += priority.mistakes.get(key) ?? 0;
  return weight;
}
