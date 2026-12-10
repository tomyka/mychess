import 'server-only';
// Importing My games from Lichess (#435): the use case behind the "Import
// from Lichess" button. Counted on the account's own counter, it fetches the
// games of the linked Lichess account since the last import and stores them
// as an upload's games are stored. The rules (what is wanted, which side,
// the window, the room left) live in the domain; this file asks the client,
// stores games and cursor together, and reports.
import type { Result } from '@mychess/chess';
import {
  addImportedGamesWithCursor,
  countRateLimited,
  markGameSynced,
  readGameSync,
  readGameSyncedAt,
} from '@mychess/db';
import {
  decideLichessBatch,
  LICHESS_IMPORT_RATE_LIMIT,
  LICHESS_IMPORTED_PERFS,
  lichessImportRateKey,
  lichessImportWindow,
  type Account,
  type LichessImportWindow,
} from '@mychess/domain';
import {
  LichessUserIdError,
  lichessUserGames,
  type LichessGamesRefusal,
  type LichessGamesResult,
} from '@mychess/integrations';
import { getDb } from './db';
import { readWebEnv } from './env';
import {
  addGamesSummary,
  NOTHING_ADDED,
  type AddGamesSummary,
} from './imported-games';
import { lichessUsername } from './provider-links';

const NOT_LINKED = 'lichess.notLinked';

/** The longest one press waits for Lichess, in milliseconds. */
const FETCH_TIMEOUT_MS = 90_000;

/** What an import came to: an upload's summary and how the fetch went. */
interface LichessImportSummary extends AddGamesSummary {
  /** The games Lichess gave, the ignored ones included. */
  readonly fetched: number;
  /** Games not asked for on purpose (bullet, variants): only counted. */
  readonly ignored: number;
  /** The fetch came back full: older or newer games may remain. */
  readonly atLimit: boolean;
}

/** Why an import is refused as a whole: a message-catalogue key. */
type LichessImportRefusalReason =
  | typeof LICHESS_IMPORT_RATE_LIMIT.reason
  | typeof NOT_LINKED
  | LichessGamesRefusal['reason'];

interface LichessImportRefusal {
  readonly reason: LichessImportRefusalReason;
  readonly limit?: number;
}

export type LichessImportOutcome =
  | { readonly ok: true; readonly summary: LichessImportSummary }
  | { readonly ok: false; readonly refusal: LichessImportRefusal };

const refuse = (refusal: LichessImportRefusal): LichessImportOutcome => ({
  ok: false,
  refusal,
});

/** The network: the client builds every URL from its checked origin. */
const network = (url: string, init: RequestInit): Promise<Response> =>
  fetch(url, init);

/**
 * The games of the account's linked Lichess id, or the refusal. A stored id
 * the client says Lichess would not issue (LichessUserIdError) is no usable
 * link: not linked. Any other error, an invalid base URL (a RangeError too)
 * included, is a configuration or programmer error and propagates.
 */
async function fetchGames(
  username: string,
  window: LichessImportWindow,
): Promise<Result<LichessGamesResult, LichessImportRefusal>> {
  try {
    const result = await lichessUserGames({
      fetch: network,
      id: username,
      since: window.since,
      max: window.max,
      perfTypes: LICHESS_IMPORTED_PERFS,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      ...baseUrl(),
    });
    return result.ok
      ? { ok: true, value: result.value }
      : { ok: false, refusal: result.refusal };
  } catch (error) {
    if (error instanceof LichessUserIdError) {
      return { ok: false, refusal: { reason: NOT_LINKED } };
    }
    throw error;
  }
}

/** The configured Lichess origin; none leaves the client's default. */
function baseUrl(): { baseUrl?: string } {
  const { LICHESS_API_URL } = readWebEnv();
  return LICHESS_API_URL === undefined ? {} : { baseUrl: LICHESS_API_URL };
}

/** Where the last import stopped: the window of this one. */
async function windowOf(
  account: Account,
  now: Date,
): Promise<LichessImportWindow> {
  const cursor = await readGameSync(getDb(), account.id, 'lichess');
  return lichessImportWindow(cursor, now);
}

/**
 * Stores what the batch brings and moves the cursor in the one transaction
 * (the domain says where it goes; the db keeps it back when the cap left a
 * game out). No games fetched (no cursor) changes nothing.
 */
async function summarise(
  account: Account,
  request: { fetched: LichessGamesResult; username: string; max: number },
  now: Date,
): Promise<LichessImportSummary> {
  const { fetched, username, max } = request;
  const { games, dropped } = fetched;
  const { ready, refused, ignored, cursor, atLimit } = decideLichessBatch({
    games,
    dropped,
    username,
    window: { max },
  });
  const added =
    cursor === null
      ? NOTHING_ADDED
      : await addImportedGamesWithCursor(getDb(), account.id, ready, {
          now,
          cursor: { source: 'lichess', lastGameAt: cursor },
        });
  const summary = await addGamesSummary(account, {
    added,
    skipped: [],
    refused,
    ready,
  });
  return {
    ...summary,
    fetched: games.length,
    ignored,
    atLimit,
  };
}

/**
 * Imports the games of the account's linked Lichess id since its last
 * import. Counted before anything is fetched; a refusal (not linked, rate
 * limit, Lichess down or no such user) changes nothing, the cursor included.
 * Games are stored as an upload's are, side from the Lichess ids; the cursor
 * moves to the newest game fetched, so an ignored or a later deleted game
 * never returns, unless the cap left a game out (then it stays). Every
 * import that is not refused records its time, nothing fetched included (#484).
 */
export async function importFromLichess(
  account: Account,
  now: Date,
): Promise<LichessImportOutcome> {
  const counted = await countRateLimited(
    getDb(),
    lichessImportRateKey(account.id),
    LICHESS_IMPORT_RATE_LIMIT,
    now,
  );
  if (!counted.ok) return refuse(counted.refusal);
  const linked = await lichessUsername();
  if (linked === null) return refuse({ reason: NOT_LINKED });
  // Lichess ids are lower case; the stored one is not relied on to be.
  const username = linked.toLowerCase();
  const window = await windowOf(account, now);
  const fetched = await fetchGames(username, window);
  if (!fetched.ok) return refuse(fetched.refusal);
  const summary = await summarise(
    account,
    { fetched: fetched.value, username, max: window.max },
    now,
  );
  await markGameSynced(getDb(), account.id, 'lichess', now);
  return { ok: true, summary };
}

/** When the account last synced from Lichess successfully (#484), or null before the first. */
export function lichessSyncedAt(account: Account): Promise<Date | null> {
  return readGameSyncedAt(getDb(), account.id, 'lichess');
}
