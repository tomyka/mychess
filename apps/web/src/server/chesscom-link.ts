import 'server-only';
// Linking a Chess.com account in Settings (#436, R-314): ask for a code for
// a username, check it against the public profile's Location once, unlink.
// The rules (the code, its expiry, the match, one account each) live in the
// domain and the db's unique keys; this file reads, asks the client, stores.
import { randomInt } from 'node:crypto';
import {
  countRateLimited,
  linkChesscom,
  readChesscomCode,
  readChesscomLink,
  saveChesscomCode,
  unlinkChesscom,
} from '@mychess/db';
import {
  CHESSCOM_CHECK_RATE_LIMIT,
  canRequestChesscomCode,
  chesscomCheckRateKey,
  chesscomCodeExpiry,
  decideChesscomLink,
  liveChesscomCode,
  newChesscomCode,
  parseChesscomUsername,
  type Account,
  type CHESSCOM_LINK_REFUSALS,
} from '@mychess/domain';
import { chesscomProfile, type ChesscomRefusal } from '@mychess/integrations';
import { network } from './account-import';
import { chesscomBaseUrl } from './chesscom-api';
import { getDb } from './db';

/** The longest a check waits for Chess.com, in milliseconds. */
const PROFILE_TIMEOUT_MS = 15_000;

/** What Settings shows of the account's Chess.com link. */
export interface ChesscomLinkView {
  /** The linked account, by its username as Chess.com writes it. */
  readonly linked: { readonly username: string } | null;
  /** The code waiting to be checked, while it works (none once linked). */
  readonly pending: {
    readonly username: string;
    readonly code: string;
    /** ISO time the code stops working. */
    readonly expiresAt: string;
  } | null;
}

/** Why a link step is refused: a message-catalogue key. */
export type ChesscomLinkRefusalReason =
  | (typeof CHESSCOM_LINK_REFUSALS)[keyof typeof CHESSCOM_LINK_REFUSALS]
  | typeof CHESSCOM_CHECK_RATE_LIMIT.reason
  | ChesscomRefusal['reason'];

export type ChesscomLinkOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly refusal: {
        readonly reason: ChesscomLinkRefusalReason;
        readonly limit?: number;
      };
    };

const DONE: ChesscomLinkOutcome = { ok: true };

const refused = (refusal: {
  readonly reason: ChesscomLinkRefusalReason;
  readonly limit?: number;
}): ChesscomLinkOutcome => ({ ok: false, refusal });

/** The account's link, or its live pending code, for Settings. */
export async function chesscomLinkView(
  account: Account,
  now: Date,
): Promise<ChesscomLinkView> {
  const link = await readChesscomLink(getDb(), account.id);
  if (link !== null) {
    return { linked: { username: link.username }, pending: null };
  }
  const live = liveChesscomCode(
    await readChesscomCode(getDb(), account.id),
    now,
  );
  if (!live.ok) return { linked: null, pending: null };
  const { username, code, expiresAt } = live.value;
  return {
    linked: null,
    pending: { username, code, expiresAt: expiresAt.toISOString() },
  };
}

/**
 * A new code for the typed username, replacing any before it; refused for
 * a username the app will not ask Chess.com for, or while a Chess.com
 * account is linked (one each). Nothing is asked of Chess.com yet.
 */
export async function requestChesscomCode(
  account: Account,
  input: unknown,
  now: Date,
): Promise<ChesscomLinkOutcome> {
  const username = parseChesscomUsername(input);
  if (!username.ok) return refused(username.refusal);
  const linked = await readChesscomLink(getDb(), account.id);
  const allowed = canRequestChesscomCode(linked !== null);
  if (!allowed.ok) return refused(allowed.refusal);
  await saveChesscomCode(
    getDb(),
    account.id,
    {
      username: username.value,
      code: newChesscomCode(randomInt),
      expiresAt: chesscomCodeExpiry(now),
    },
    now,
  );
  return DONE;
}

/**
 * Checks the pending code: counted (ten a minute), then refused without a
 * live code; otherwise reads the public profile once and links the account
 * when its Location holds the code. A Chess.com account another player
 * linked is refused; a refusal changes nothing.
 */
export async function checkChesscomCode(
  account: Account,
  now: Date,
): Promise<ChesscomLinkOutcome> {
  const counted = await countRateLimited(
    getDb(),
    chesscomCheckRateKey(account.id),
    CHESSCOM_CHECK_RATE_LIMIT,
    now,
  );
  if (!counted.ok) return refused(counted.refusal);
  const pending = liveChesscomCode(
    await readChesscomCode(getDb(), account.id),
    now,
  );
  if (!pending.ok) return refused(pending.refusal);
  const profile = await chesscomProfile({
    fetch: network,
    username: pending.value.username,
    signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    ...chesscomBaseUrl(),
  });
  if (!profile.ok) return refused(profile.refusal);
  const link = decideChesscomLink(pending.value, profile.value);
  if (!link.ok) return refused(link.refusal);
  const stored = await linkChesscom(getDb(), account.id, link.value, now);
  return stored.ok ? DONE : refused(stored.refusal);
}

/** Removes the account's Chess.com link; its imported games stay. */
export async function unlinkChesscomAccount(account: Account): Promise<void> {
  await unlinkChesscom(getDb(), account.id);
}
