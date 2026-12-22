/**
 * The groups a repertoire import lists the file's games in (R-325): one per
 * opening, keyed by its name and ECO code, in order of its first game in
 * the file, then one for the lines that reach no named opening, then the
 * tests and the played games (R-324), each one group, last.
 */
import type { GameKind } from './game-kind';

/**
 * What a group holds: the lines reaching one opening, the lines reaching
 * none, the tests, or the played games.
 */
export type GameGroupKind = 'opening' | 'other' | 'test' | 'played';

/** What a game is grouped by. */
export interface GroupedGame {
  /** Its 1-based number among the file's games. */
  readonly game: number;
  readonly kind: GameKind;
  /** The named line its main line reaches (R-216), or null. */
  readonly opening: string | null;
  /** That line's ECO code, or null. */
  readonly eco: string | null;
}

/** A group's heading: its kind, and its opening's name and ECO code. */
interface GameGroupHead {
  readonly kind: GameGroupKind;
  /** The opening's name, for an opening group; null for the others. */
  readonly name: string | null;
  /** The opening's ECO code, for an opening group; null for the others. */
  readonly eco: string | null;
}

/** A group of the file's games, as the import lists it. */
export interface GameGroup extends GameGroupHead {
  /** What tells it from the file's other groups. */
  readonly key: string;
  /** Its games' numbers, in file order. */
  readonly games: readonly number[];
}

/** The groups listed last, in this order. */
const LAST: readonly GameGroupKind[] = ['test', 'played'];

/** The group `game` is listed in. */
function groupHead(game: GroupedGame): GameGroupHead {
  if (game.kind !== 'line') return { kind: game.kind, name: null, eco: null };
  if (game.opening === null) return { kind: 'other', name: null, eco: null };
  return { kind: 'opening', name: game.opening, eco: game.eco };
}

/** The key of `game`'s group: games with the same key share a group. */
export function groupKey(game: GroupedGame): string {
  const { kind, name, eco } = groupHead(game);
  return JSON.stringify([kind, name, eco]);
}

/** `games` in their groups, each group's games in file order (R-325). */
export function gameGroups(games: readonly GroupedGame[]): GameGroup[] {
  const groups = new Map<string, GameGroup & { games: number[] }>();
  for (const game of games) {
    const key = groupKey(game);
    const group = groups.get(key) ?? { ...groupHead(game), key, games: [] };
    group.games.push(game.game);
    groups.set(key, group);
  }
  const all = [...groups.values()];
  const lines = all.filter((group) => !LAST.includes(group.kind));
  const last = LAST.flatMap((kind) => all.filter((g) => g.kind === kind));
  return [...lines, ...last];
}
