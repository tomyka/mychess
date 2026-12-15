import 'server-only';
// Importing My games from Chess.com (#436, R-314): the use case behind the
// "Sync from Chess.com" button. The flow is every account import's
// (account-import.ts); this file says how Chess.com is asked: the linked
// username, the months back to the window's start (the domain's rule of a
// wanted game tells the client when it has read enough), the configured
// origin, and the domain's decision of the batch.
import type { Result } from '@mychess/chess';
import { readChesscomLink } from '@mychess/db';
import {
  decideChesscomBatch,
  isChesscomGameWanted,
  type Account,
  type AccountImportWindow,
} from '@mychess/domain';
import {
  ChesscomUsernameError,
  chesscomGames,
  type ChesscomRefusal,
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
import { chesscomBaseUrl } from './chesscom-api';
import { getDb } from './db';

const NOT_LINKED = 'chesscom.notLinked';

/** Why a Chess.com import is refused, besides the rate limit. */
type ChesscomImportRefusal = typeof NOT_LINKED | ChesscomRefusal['reason'];

export type ChesscomImportOutcome = AccountImportOutcome<ChesscomImportRefusal>;

/**
 * The games of the linked username in the window, decided, or the refusal.
 * A stored username the client will not ask for is no usable link: not
 * linked. Any other error, an invalid base URL included, propagates.
 */
async function fetchDecided(
  username: string,
  window: AccountImportWindow,
): Promise<Result<DecidedBatch, { readonly reason: ChesscomImportRefusal }>> {
  try {
    const result = await chesscomGames({
      fetch: network,
      username,
      since: window.since,
      max: window.max,
      wanted: isChesscomGameWanted,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      ...chesscomBaseUrl(),
    });
    if (!result.ok) return result;
    const { games, dropped, skippedMonths } = result.value;
    const decision = decideChesscomBatch({ games, dropped, username, window });
    return {
      ok: true,
      value: { decision, fetched: decision.taken, skippedMonths },
    };
  } catch (error) {
    if (error instanceof ChesscomUsernameError) {
      return { ok: false, refusal: { reason: NOT_LINKED } };
    }
    throw error;
  }
}

/** The linked Chess.com username in lower case, or null. */
async function linked(account: Account): Promise<string | null> {
  return (await readChesscomLink(getDb(), account.id))?.accountId ?? null;
}

const CHESSCOM: AccountImporter<ChesscomImportRefusal> = {
  source: 'chesscom',
  notLinked: NOT_LINKED,
  linked,
  fetchDecided,
};

/**
 * Imports the games of the account's linked Chess.com account since its
 * last import, as every account import does (importFromAccount).
 */
export function importFromChesscom(
  account: Account,
  now: Date,
): Promise<ChesscomImportOutcome> {
  return importFromAccount(account, now, CHESSCOM);
}

/** When the account last synced from Chess.com (#484), or null before the first. */
export function chesscomSyncedAt(account: Account): Promise<Date | null> {
  return accountSyncedAt(account, 'chesscom');
}

/** Whether the account has a Chess.com account linked (#436). */
export async function chesscomLinked(account: Account): Promise<boolean> {
  return (await readChesscomLink(getDb(), account.id)) !== null;
}
