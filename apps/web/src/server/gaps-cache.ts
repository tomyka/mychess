import 'server-only';
// The gaps of a repertoire from a player's own games (R-323), kept per
// repertoire version (#521) so a page render does not read and check the
// player's games again. In process memory and bounded: the least recently
// used entry goes first. A pure performance layer: the key holds every
// input the gaps depend on, so an entry is only ever served for the same
// inputs, and never to another account.

/** Everything the gaps of a repertoire depend on. */
export interface GapsKey {
  /** The session account, whose games the gaps read. */
  readonly accountId: string;
  readonly repertoireId: string;
  /** The repertoire's version: its graph is fixed for a version. */
  readonly version: number;
  /** `gapGamesStamp`: the games and mistakes the gaps read. */
  readonly stamp: string;
  /** The Vilnius day of the read: the twelve-month window moves with it. */
  readonly day: string;
}

export interface GapsCache<V> {
  get(key: GapsKey): V | undefined;
  set(key: GapsKey, value: V): void;
}

/** One string per key; JSON keeps the fields apart whatever they hold. */
const keyOf = (key: GapsKey): string =>
  JSON.stringify([
    key.accountId,
    key.repertoireId,
    key.version,
    key.stamp,
    key.day,
  ]);

/** A cache of at most `limit` entries, evicting the least recently used. */
export function gapsCache<V>(limit: number): GapsCache<V> {
  const entries = new Map<string, V>();
  return {
    get(key) {
      const k = keyOf(key);
      const value = entries.get(k);
      if (value === undefined) return undefined;
      // A Map iterates in insertion order: re-inserting marks it most recent.
      entries.delete(k);
      entries.set(k, value);
      return value;
    },
    set(key, value) {
      const k = keyOf(key);
      entries.delete(k);
      entries.set(k, value);
      for (const oldest of entries.keys()) {
        if (entries.size <= limit) break;
        entries.delete(oldest);
      }
    },
  };
}
