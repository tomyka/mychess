/**
 * The opening of the position a path reaches (R-263), from names the server
 * resolved. This module never references the ECO table, so a browser
 * module may use it without the table reaching its bundle (S3 decision 17):
 * the server sends the page the named positions of the repertoire
 * (`namedPositions`), and the page looks its path up in them.
 */

/** An opening as the page shows it: "D61 · name". */
export interface Opening {
  readonly code: string;
  readonly name: string;
}

/** Named positions by position key: what the server sends the page. */
export type NamedPositions = Readonly<Record<string, Opening>>;

/** A move as a path holds it: the positions it leaves and reaches. */
interface PathMove {
  readonly from: string;
  readonly to: string;
}

/**
 * The deepest named position among `keys`, the positions a line passes
 * through in order, or null. A position already passed (a repetition) is
 * not a new match, so returning to a shallower opening keeps the one found
 * further on. `classifyKeys` is this over the ECO table.
 */
export function deepestNamed<T>(
  keys: readonly string[],
  named: (key: string) => T | undefined,
): T | null {
  const reached = new Set<string>();
  let found: T | null = null;
  for (const key of keys) {
    if (!reached.has(key)) found = named(key) ?? found;
    reached.add(key);
  }
  return found;
}

/** The positions `path` passes: each move's start, then the last one's end. */
export function pathKeys(path: readonly PathMove[]): string[] {
  const last = path.at(-1);
  if (last === undefined) return [];
  return [...path.map((move) => move.from), last.to];
}

/**
 * The opening of the position `path` reaches: the deepest of `named` it
 * passes, so a transposition is named whatever the move order and the
 * variation's root. Null at the root or when none is named.
 */
export function openingOnPath(
  path: readonly PathMove[],
  named: NamedPositions,
): Opening | null {
  return deepestNamed(pathKeys(path), (key) => named[key]);
}
