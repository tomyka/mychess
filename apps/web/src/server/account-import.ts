import 'server-only';
// Importing My games from a linked account (#435 Lichess, #436 Chess.com):
// the one flow behind each "Sync" button. Counted on the account's own
// counter for that source, it reads the cursor, fetches the games of the
// linked account since the last import through the source's client, lets
// the domain decide them, stores games and cursor together and reports as
// an upload does. The rules (what is wanted, which side, the window, the
// room left) live in the domain; each source only says how it fetches.
import type { Result } from '@mychess/chess';
import {
  addImportedGamesWithCursor,
  countRateLimited,
  markGameSynced,
  readGameSync,
  readGameSyncedAt,
  syncGameTraining,
} from '@mychess/db';
import {
  ACCOUNT_IMPORT_RATE_LIMIT,
  accountImportRateKey,
  accountImportWindow,
  type Account,
  type AccountBatchDecision,
  type AccountImportWindow,
} from '@mychess/domain';
import { getDb } from './db';
import {
  addGamesSummary,
  NOTHING_ADDED,
  type AddGamesSummary,
} from './imported-games';

/** The sources a player links an account at. */
type ImportSource = 'lichess' | 'chesscom';

/** The longest one press waits for the source, in milliseconds. */
export const FETCH_TIMEOUT_MS = 90_000;

/** The network: the clients build every URL from their checked origin. */
export const network = (url: string, init: RequestInit): Promise<Response> =>
  fetch(url, init);

/** What an import came to: an upload's summary and how the fetch went. */
interface AccountImportSummary extends AddGamesSummary {
  /** The games the source gave, as the source counts them. */
  readonly fetched: number;
  /** Games not asked for on purpose (bullet, variants): only counted. */
  readonly ignored: number;
  /** The fetch came back full: older or newer games may remain. */
  readonly atLimit: boolean;
  /** Months the source held too many games of to read, passed over (#502). */
  readonly skippedMonths: number;
}

/** An import refused as a whole: a message-catalogue key, and a limit. */
interface AccountImportRefusal<R extends string> {
  readonly reason: R | typeof ACCOUNT_IMPORT_RATE_LIMIT.reason;
  readonly limit?: number;
}

export type AccountImportOutcome<R extends string> =
  | { readonly ok: true; readonly summary: AccountImportSummary }
  | { readonly ok: false; readonly refusal: AccountImportRefusal<R> };

/** A fetched batch as the domain decided it, and the count to report. */
export interface DecidedBatch {
  readonly decision: AccountBatchDecision;
  readonly fetched: number;
  /** Months passed over as too large to read (Chess.com, #502); 0 for others. */
  readonly skippedMonths: number;
}

/** How one source fetches; `R` its refusals (not linked among them). */
export interface AccountImporter<R extends string> {
  readonly source: ImportSource;
  /** The refusal when no account of the source is linked. */
  readonly notLinked: R;
  /** The linked account's username at the source, or null. */
  linked(account: Account): Promise<string | null>;
  /** Fetches the window's games and has the domain decide them. */
  fetchDecided(
    username: string,
    window: AccountImportWindow,
  ): Promise<Result<DecidedBatch, { readonly reason: R }>>;
}

const refuse = <R extends string>(
  refusal: AccountImportRefusal<R>,
): AccountImportOutcome<R> => ({ ok: false, refusal });

/**
 * Stores what the batch brings and moves the cursor in the one transaction
 * (the domain says where it goes; the db keeps it back when the cap left a
 * game out). No games fetched (no cursor) changes nothing.
 */
async function summarise(
  account: Account,
  source: ImportSource,
  { decision, fetched, skippedMonths }: DecidedBatch,
  now: Date,
): Promise<AccountImportSummary> {
  const { ready, refused, ignored, cursor, atLimit } = decision;
  const added =
    cursor === null
      ? NOTHING_ADDED
      : await addImportedGamesWithCursor(getDb(), account.id, ready, {
          now,
          cursor: { source, lastGameAt: cursor },
        });
  // The new games' mistakes are applied now (R-315), not on the next Today.
  await syncGameTraining(getDb(), account.id, now);
  const summary = await addGamesSummary(account, {
    added,
    skipped: [],
    refused,
    ready,
  });
  return { ...summary, fetched, ignored, atLimit, skippedMonths };
}

/**
 * Imports the games of the account linked at the importer's source since
 * its last import. Counted before anything is fetched; a refusal (rate
 * limit, not linked, the source down or no such user) changes nothing, the
 * cursor included. Games are stored as an upload's are; the cursor moves to
 * the newest game fetched, so an ignored or a later deleted game never
 * returns, unless the cap left a game out (then it stays). Every import
 * that is not refused records its time, nothing fetched included (#484).
 */
export async function importFromAccount<R extends string>(
  account: Account,
  now: Date,
  importer: AccountImporter<R>,
): Promise<AccountImportOutcome<R>> {
  const { source } = importer;
  const counted = await countRateLimited(
    getDb(),
    accountImportRateKey(source, account.id),
    ACCOUNT_IMPORT_RATE_LIMIT,
    now,
  );
  if (!counted.ok) return refuse<R>(counted.refusal);
  const username = await importer.linked(account);
  if (username === null) return refuse({ reason: importer.notLinked });
  const cursor = await readGameSync(getDb(), account.id, source);
  const window = accountImportWindow(cursor, now);
  const fetched = await importer.fetchDecided(username, window);
  if (!fetched.ok) return refuse(fetched.refusal);
  const summary = await summarise(account, source, fetched.value, now);
  await markGameSynced(getDb(), account.id, source, now);
  return { ok: true, summary };
}

/** When the account last synced from `source` (#484), or null before the first. */
export function accountSyncedAt(
  account: Account,
  source: ImportSource,
): Promise<Date | null> {
  return readGameSyncedAt(getDb(), account.id, source);
}
