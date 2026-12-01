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
  countImportedGames,
  countRateLimited,
  readGameSync,
} from '@mychess/db';
import {
  intakeLichessGames,
  LICHESS_IMPORT_RATE_LIMIT,
  lichessGamesToImport,
  lichessImportRateKey,
  lichessImportWindow,
  lichessLimitHit,
  notStoredGames,
  roomLeft,
  type Account,
} from '@mychess/domain';
import {
  lichessUserGames,
  type LichessGame,
  type LichessGamesRefusal,
} from '@mychess/integrations';
import { getDb } from './db';
import { readWebEnv } from './env';
import type { AddGamesSummary } from './imported-games';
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

interface Window {
  readonly since: number | null;
  readonly max: number;
}

/**
 * The games of the account's linked Lichess id, or the refusal. A stored id
 * the client says Lichess would not issue (RangeError) is no usable link:
 * not linked. The client's base URL is checked at start-up (env.ts), so it
 * is never what raises it.
 */
async function fetchGames(
  username: string,
  window: Window,
): Promise<Result<readonly LichessGame[], LichessImportRefusal>> {
  try {
    const result = await lichessUserGames({
      fetch: network,
      id: username,
      since: window.since,
      max: window.max,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      ...baseUrl(),
    });
    return result.ok
      ? { ok: true, value: result.value.games }
      : { ok: false, refusal: result.refusal };
  } catch (error) {
    if (error instanceof RangeError) {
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
async function windowOf(account: Account): Promise<Window> {
  const cursor = await readGameSync(getDb(), account.id, 'lichess');
  return lichessImportWindow(cursor === null ? null : cursor.getTime());
}

/** The newest creation time of the games, ignored ones included. */
const newestOf = (games: readonly LichessGame[]): Date =>
  new Date(Math.max(...games.map((game) => game.createdAt)));

/**
 * Stores what the games bring and moves the cursor in the one transaction.
 * No games fetched changes nothing, the cursor included.
 */
async function summarise(
  account: Account,
  request: { games: readonly LichessGame[]; username: string; max: number },
  now: Date,
): Promise<LichessImportSummary> {
  const { games, username, max } = request;
  const { keep, ignored } = lichessGamesToImport(games);
  const { ready, refused } = intakeLichessGames({ games: keep, username });
  const added =
    games.length === 0
      ? { added: 0, duplicates: 0, notStored: [] }
      : await addImportedGamesWithCursor(getDb(), account.id, ready, {
          now,
          cursor: { source: 'lichess', lastGameAt: newestOf(games) },
        });
  const stored = await countImportedGames(getDb(), account.id);
  return {
    added: added.added,
    duplicates: added.duplicates,
    notStored: notStoredGames({
      skipped: [],
      refused,
      ready,
      leftOut: added.notStored,
    }),
    slotsLeft: roomLeft(stored),
    fetched: games.length,
    ignored,
    atLimit: lichessLimitHit(games.length, max),
  };
}

/**
 * Imports the games of the account's linked Lichess id since its last
 * import. Counted before anything is fetched; a refusal (not linked, rate
 * limit, Lichess down or no such user) changes nothing, the cursor included.
 * Games are stored as an upload's are, side from the Lichess ids; the cursor
 * moves to the newest game fetched, so an ignored or a later deleted game
 * never returns.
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
  const username = await lichessUsername();
  if (username === null) return refuse({ reason: NOT_LINKED });
  const window = await windowOf(account);
  const fetched = await fetchGames(username, window);
  if (!fetched.ok) return refuse(fetched.refusal);
  const summary = await summarise(
    account,
    { games: fetched.value, username, max: window.max },
    now,
  );
  return { ok: true, summary };
}
