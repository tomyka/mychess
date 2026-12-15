import 'server-only';
// Importing My games from Lichess (#435): the use case behind the "Sync from
// Lichess" button. The flow is every account import's (account-import.ts);
// this file says how Lichess is asked: the linked Lichess id, the domain's
// perfs, the configured origin, and the domain's decision of the batch.
import type { Result } from '@mychess/chess';
import {
  decideLichessBatch,
  LICHESS_IMPORTED_PERFS,
  type Account,
  type AccountImportWindow,
} from '@mychess/domain';
import {
  LichessUserIdError,
  lichessUserGames,
  type LichessGamesRefusal,
} from '@mychess/integrations';
import {
  accountSyncedAt,
  FETCH_TIMEOUT_MS,
  importFromAccount,
  network,
  type AccountImporter,
  type AccountImportOutcome,
  type DecidedBatch,
} from './account-import';
import { readWebEnv } from './env';
import { lichessUsername } from './provider-links';

const NOT_LINKED = 'lichess.notLinked';

/** Why a Lichess import is refused, besides the rate limit. */
type LichessRefusalReason = typeof NOT_LINKED | LichessGamesRefusal['reason'];

export type LichessImportOutcome = AccountImportOutcome<LichessRefusalReason>;

/** The configured Lichess origin; none leaves the client's default. */
function baseUrl(): { baseUrl?: string } {
  const { LICHESS_API_URL } = readWebEnv();
  return LICHESS_API_URL === undefined ? {} : { baseUrl: LICHESS_API_URL };
}

/**
 * The games of the linked Lichess id in the window, decided, or the
 * refusal. A stored id the client says Lichess would not issue
 * (LichessUserIdError) is no usable link: not linked. Any other error, an
 * invalid base URL (a RangeError too) included, is a configuration or
 * programmer error and propagates.
 */
async function fetchDecided(
  username: string,
  window: AccountImportWindow,
): Promise<Result<DecidedBatch, { readonly reason: LichessRefusalReason }>> {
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
    if (!result.ok) return result;
    const { games, dropped } = result.value;
    const decision = decideLichessBatch({ games, dropped, username, window });
    return {
      ok: true,
      value: { decision, fetched: games.length, skippedMonths: 0 },
    };
  } catch (error) {
    if (error instanceof LichessUserIdError) {
      return { ok: false, refusal: { reason: NOT_LINKED } };
    }
    throw error;
  }
}

/** Lichess ids are lower case; the stored one is not relied on to be. */
async function linked(): Promise<string | null> {
  return (await lichessUsername())?.toLowerCase() ?? null;
}

const LICHESS: AccountImporter<LichessRefusalReason> = {
  source: 'lichess',
  notLinked: NOT_LINKED,
  linked,
  fetchDecided,
};

/**
 * Imports the games of the account's linked Lichess id since its last
 * import, as every account import does (importFromAccount).
 */
export function importFromLichess(
  account: Account,
  now: Date,
): Promise<LichessImportOutcome> {
  return importFromAccount(account, now, LICHESS);
}

/** When the account last synced from Lichess successfully (#484), or null before the first. */
export function lichessSyncedAt(account: Account): Promise<Date | null> {
  return accountSyncedAt(account, 'lichess');
}
