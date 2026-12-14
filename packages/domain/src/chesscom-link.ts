/**
 * Linking a Chess.com account (#436, R-314): the player types their
 * Chess.com username, the app shows a short code, the player puts it in the
 * Location field of their public Chess.com profile, and one read of that
 * profile links the account when the Location holds the code. Chess.com
 * stays a linked username only, never a sign-in (R-68). One Chess.com
 * account links to at most one MyChess account, and a player has at most
 * one linked Chess.com account; the db holds both as unique keys.
 */
import { ok, refuse, type Result } from '@mychess/chess';

/** Why a link step is refused; each is a message-catalogue key. */
export const CHESSCOM_LINK_REFUSALS = {
  usernameInvalid: 'chesscom.usernameInvalid',
  alreadyLinked: 'chesscom.alreadyLinked',
  noCode: 'chesscom.noCode',
  codeNotFound: 'chesscom.codeNotFound',
  linkedElsewhere: 'chesscom.linkedElsewhere',
} as const;

type Refusals = typeof CHESSCOM_LINK_REFUSALS;

/** The code's fixed start, so the player sees what it is for. */
const CODE_PREFIX = 'mychess-';

/** Letters and digits no one mistakes for another (no i, l, o, 0 or 1). */
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const CODE_LENGTH = 8;

/** How long a code may be checked (lead default, R-314). */
export const CHESSCOM_CODE_MINUTES = 30;

const MINUTE = 60_000;

/**
 * A username the app accepts and the API path may carry: letters, digits,
 * `_` and `-`, 1 to 50 characters (the integrations client checks the
 * same). Chess.com answers whether it knows the name.
 */
const USERNAME = /^[A-Za-z0-9_-]{1,50}$/;

/**
 * A new code: `mychess-` and 8 characters of the unambiguous alphabet, each
 * chosen by `pick(n)`, which returns a whole number from 0 to n - 1 (the
 * server passes a cryptographic random source).
 */
export function newChesscomCode(pick: (n: number) => number): string {
  const characters = Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[pick(CODE_ALPHABET.length)] ?? '',
  );
  return `${CODE_PREFIX}${characters.join('')}`;
}

/** When a code made at `now` stops working. */
export const chesscomCodeExpiry = (now: Date): Date =>
  new Date(now.getTime() + CHESSCOM_CODE_MINUTES * MINUTE);

/** The typed username, trimmed, or `chesscom.usernameInvalid`. */
export function parseChesscomUsername(
  raw: unknown,
): Result<string, { readonly reason: Refusals['usernameInvalid'] }> {
  const username = typeof raw === 'string' ? raw.trim() : '';
  return USERNAME.test(username)
    ? ok(username)
    : refuse(CHESSCOM_LINK_REFUSALS.usernameInvalid);
}

/**
 * The id a Chess.com account is stored under: its username in lower case,
 * as Chess.com usernames are case-insensitive. One MyChess account each.
 */
export const chesscomAccountId = (username: string): string =>
  username.toLowerCase();

/** A player may ask for a code only while no Chess.com account is linked. */
export function canRequestChesscomCode(
  linked: boolean,
): Result<undefined, { readonly reason: Refusals['alreadyLinked'] }> {
  return linked ? refuse(CHESSCOM_LINK_REFUSALS.alreadyLinked) : ok();
}

/** The code waiting for the player to put in their profile. */
export interface PendingChesscomCode {
  readonly username: string;
  readonly code: string;
  readonly expiresAt: Date;
}

/**
 * The code to check at `now`: the pending one while it works, else
 * `chesscom.noCode` (none asked for, or past its 30 minutes), before the
 * profile is read.
 */
export function liveChesscomCode(
  pending: PendingChesscomCode | null,
  now: Date,
): Result<PendingChesscomCode, { readonly reason: Refusals['noCode'] }> {
  return pending !== null && now.getTime() < pending.expiresAt.getTime()
    ? ok(pending)
    : refuse(CHESSCOM_LINK_REFUSALS.noCode);
}

/** The link to store: the account id and the username to show. */
export interface ChesscomLinkValue {
  readonly accountId: string;
  readonly username: string;
}

/**
 * Whether the profile read proves the account is the player's: it is the
 * account the code was made for and its Location, trimmed and compared
 * without case, holds the code. Then the link to store, with the username
 * as the profile writes it; else `chesscom.codeNotFound`.
 */
export function decideChesscomLink(
  pending: PendingChesscomCode,
  profile: { readonly username: string; readonly location: string | null },
): Result<ChesscomLinkValue, { readonly reason: Refusals['codeNotFound'] }> {
  const accountId = chesscomAccountId(pending.username);
  const location = profile.location?.trim().toLowerCase() ?? '';
  const proves =
    chesscomAccountId(profile.username) === accountId &&
    location.includes(pending.code.toLowerCase());
  return proves
    ? ok({ accountId, username: profile.username })
    : refuse(CHESSCOM_LINK_REFUSALS.codeNotFound);
}
