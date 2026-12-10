/**
 * What a FIDE ID search reads from Lichess at search time (#316, spec
 * decisions 4 and 5), cached in this process's memory only (security
 * requirements, task 4): the published dump months for an hour, each FIDE
 * player for a day. The dumps themselves are only read by the runner.
 */
import { broadcastMonthSchema, type BroadcastMonth } from '@mychess/domain';
import {
  broadcastMonths,
  FIDE_PLAYER_REFUSALS,
  lichessFidePlayer,
  lichessFidePlayerSearch,
  type Fetch,
  type FidePlayer,
  type FidePlayerHit,
} from '@mychess/integrations';

/** How long the month list is reused: an hour (spec decision 4). */
export const MONTHS_CACHE_MS = 60 * 60_000;

/** How long a FIDE player is reused: a day (spec decision 5). */
export const PLAYER_CACHE_MS = 24 * 60 * 60_000;

/** The most players kept, so the cache cannot grow without bound. */
export const PLAYER_CACHE_SIZE = 1000;

/** How long one request to Lichess may take. */
const REQUEST_TIMEOUT_MS = 15_000;

export interface BroadcastSources {
  /** The published dump months, newest first; fails when unreadable. */
  months(): Promise<BroadcastMonth[]>;
  /**
   * The published months read now, however new the cached list, which they
   * then replace: for the nightly upkeep, whose prune must go by a list of
   * its own run (#344).
   */
  refreshMonths(): Promise<BroadcastMonth[]>;
  /** The FIDE player with `id`; null when Lichess does not give one. */
  player(id: number): Promise<FidePlayer | null>;
  /**
   * The FIDE players whose name matches `name`, best match first (R-305);
   * null when Lichess could not be asked. Not cached: a name is typed
   * rarely and the answer is the player's to pick from.
   */
  find(name: string): Promise<FidePlayerHit[] | null>;
}

export interface BroadcastSourcesDeps {
  readonly fetch: Fetch;
  readonly clock: () => Date;
}

interface Cached<T> {
  readonly value: T;
  readonly at: number;
}

/** Sources over `fetch`, with caches that start empty. */
export function createBroadcastSources({
  fetch,
  clock,
}: BroadcastSourcesDeps): BroadcastSources {
  let list: Cached<Promise<BroadcastMonth[]>> | undefined;
  const players = new Map<number, Cached<FidePlayer | null>>();
  const fresh = (entry: Cached<unknown> | undefined, ttl: number) =>
    entry !== undefined && clock().getTime() - entry.at < ttl;

  /** Reads the list now and caches the read. */
  const read = (): Promise<BroadcastMonth[]> => {
    const value = publishedMonths(fetch);
    const entry = { value, at: clock().getTime() };
    list = entry;
    // A failed read is not kept: the next search asks again.
    value.catch(() => {
      if (list === entry) list = undefined;
    });
    return value;
  };

  return {
    months() {
      if (list === undefined || !fresh(list, MONTHS_CACHE_MS)) return read();
      return list.value;
    },
    refreshMonths: read,
    async find(name) {
      const found = await lichessFidePlayerSearch(
        fetch,
        name,
        AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      );
      return found.ok ? found.value : null;
    },
    async player(id) {
      const cached = players.get(id);
      if (cached !== undefined && fresh(cached, PLAYER_CACHE_MS)) {
        return cached.value;
      }
      const found = await knownPlayer(fetch, id);
      if (found === undefined) return null;
      remember(players, id, { value: found, at: clock().getTime() });
      return found;
    },
  };
}

async function publishedMonths(fetch: Fetch): Promise<BroadcastMonth[]> {
  const months = await broadcastMonths(
    fetch,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  );
  return months.flatMap((month) => {
    const parsed = broadcastMonthSchema.safeParse(month);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * The player Lichess gives for `id`, null when it gives none (not found, or
 * an answer that does not parse), or undefined when Lichess was unavailable,
 * so the next search asks again. The header is optional (spec decision 5),
 * so an unavailable Lichess only drops it. An `id` that is no FIDE ID is a
 * programmer error and fails.
 */
async function knownPlayer(
  fetch: Fetch,
  id: number,
): Promise<FidePlayer | null | undefined> {
  const player = await lichessFidePlayer(
    fetch,
    id,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  );
  if (player.ok) return player.value;
  return player.refusal.reason === FIDE_PLAYER_REFUSALS.unavailable
    ? undefined
    : null;
}

/** Keeps `entry` as the newest, dropping the oldest past the size cap. */
function remember<K, V>(cache: Map<K, V>, key: K, entry: V): void {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size <= PLAYER_CACHE_SIZE) return;
  const oldest = cache.keys().next();
  if (oldest.done !== true) cache.delete(oldest.value);
}
