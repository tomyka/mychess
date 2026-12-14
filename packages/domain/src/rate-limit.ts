/**
 * Request limits counted per key in fixed windows, stored in our own
 * request_counters table (security A6): a counter keeps the requests
 * allowed in the current window and the time that window opened.
 */
import type { Result } from '@mychess/chess';

/**
 * At most `max` requests in a window of `windowMs`; a request over it is
 * refused with `reason`, a message-catalogue key.
 */
export interface RateRule<R extends string = string> {
  readonly windowMs: number;
  readonly max: number;
  readonly reason: R;
}

/** A key's stored count; `windowStart` is epoch milliseconds. */
export interface RateCounter {
  readonly count: number;
  readonly windowStart: number;
}

/** A request over its rule's limit. */
export interface RateRefusal<R extends string = string> {
  readonly reason: R;
  readonly limit: number;
}

/** An account runs at most ten import confirms a minute (R-119, R-208). */
export const IMPORT_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'pgn.tooManyImports',
} as const satisfies RateRule;

/** An account runs at most thirty import previews a minute (R-208). */
export const IMPORT_PREVIEW_RATE_LIMIT = {
  windowMs: 60_000,
  max: 30,
  reason: 'pgn.tooManyPreviews',
} as const satisfies RateRule;

/** An account adds games to My games at most ten times a minute (#434). */
export const GAMES_ADD_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'games.tooManyUploads',
} as const satisfies RateRule;

/** The counter of an account's game uploads (#434). */
export const gamesAddRateKey = (accountId: string): string =>
  `games-add:${accountId}`;

/**
 * An account imports from each linked account at most once a minute:
 * Lichess (#435) and Chess.com (#436, R-314), each on its own counter.
 */
export const ACCOUNT_IMPORT_RATE_LIMIT = {
  windowMs: 60_000,
  max: 1,
  reason: 'games.tooManyImports',
} as const satisfies RateRule;

/** The counter of an account's imports from `source` (#435, #436). */
export const accountImportRateKey = (
  source: 'lichess' | 'chesscom',
  accountId: string,
): string => `${source}-import:${accountId}`;

/** An account checks its Chess.com code at most ten times a minute (#436). */
export const CHESSCOM_CHECK_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'chesscom.tooManyChecks',
} as const satisfies RateRule;

/** The counter of an account's Chess.com code checks (#436). */
export const chesscomCheckRateKey = (accountId: string): string =>
  `chesscom-check:${accountId}`;

/**
 * A sign-in magic link is mailed at most three times a minute per client
 * address (security A6). Better Auth counts it, as a custom rule whose
 * window is in seconds.
 */
export const MAGIC_LINK_RATE_LIMIT = { windowMs: 60_000, max: 3 } as const;

/**
 * A sign-in magic link is mailed to one inbox at most five times an hour,
 * whichever client asks (#264), so many client addresses cannot flood one
 * inbox. Counted for every address, with an account or not, so the answer
 * never tells whether one exists; refused as the client-address limit is.
 */
export const MAGIC_LINK_EMAIL_RATE_LIMIT = {
  windowMs: 3_600_000,
  max: 5,
  reason: 'signIn.error.tooManyRequests',
} as const satisfies RateRule;

/** The counter of an account's import confirms (R-119). */
export const importRateKey = (accountId: string): string =>
  `pgn-import:${accountId}`;

/** The counter of an account's previews, apart from its confirms (R-208). */
export const importPreviewRateKey = (accountId: string): string =>
  `pgn-preview:${accountId}`;

/**
 * The inbox a canonical email reaches: its local part without a plus
 * suffix, so `a+1@x` and `a+2@x` share one counter (#264). A plus that
 * starts the local part names no suffix and stays. Accounts are still keyed
 * by the whole canonical email.
 */
function inboxOf(canonicalEmail: string): string {
  const at = canonicalEmail.lastIndexOf('@');
  const plus = canonicalEmail.indexOf('+');
  if (plus <= 0 || plus > at) return canonicalEmail;
  return canonicalEmail.slice(0, plus) + canonicalEmail.slice(at);
}

/**
 * The counter of the links mailed to one inbox (#264), named by `digest` of
 * the inbox (a one-way hash the caller supplies), so the counter table never
 * holds an address.
 */
export const magicLinkEmailRateKey = (
  canonicalEmail: string,
  digest: (inbox: string) => string,
): string => `magic-link-email:${digest(inboxOf(canonicalEmail))}`;

/**
 * Counts a request at `now` (epoch milliseconds) against `counter` (none
 * yet: undefined): the counter to store when it is allowed, or the refusal.
 * A fixed window (R-119 "at most ten a minute"): a request a whole window
 * after the window opened opens a new one; otherwise a count at the maximum
 * refuses. Better Auth's own rule (a window of quiet since the last allowed
 * request) would refuse a steady pace under the maximum.
 *
 * A request may count as `weight` (default 1), such as a batch counted by
 * its results: it is refused, and nothing counted, when the window's count
 * plus its weight would pass the maximum.
 */
export function countRequest<R extends string>(
  counter: RateCounter | undefined,
  rule: RateRule<R>,
  now: number,
  weight = 1,
): Result<RateCounter, RateRefusal<R>> {
  const current =
    counter === undefined || now >= counter.windowStart + rule.windowMs
      ? { count: 0, windowStart: now }
      : counter;
  if (current.count + weight > rule.max) {
    return { ok: false, refusal: { reason: rule.reason, limit: rule.max } };
  }
  return {
    ok: true,
    value: { count: current.count + weight, windowStart: current.windowStart },
  };
}

/** Result batches an account may post a minute (S6, security A6). */
export const TRAINING_RATE_LIMIT = {
  windowMs: 60_000,
  max: 120,
  reason: 'training.tooManyResults',
} as const satisfies RateRule;

/** The one counter of an account's result batches. */
export const trainingRateKey = (accountId: string): string =>
  `training:${accountId}`;

/**
 * Results an account may post a minute, whatever the batches carry them
 * (S6, security A6): each batch counts as its length, after parsing.
 */
export const TRAINING_RESULTS_RATE_LIMIT = {
  windowMs: 60_000,
  max: 600,
  reason: 'training.tooManyResults',
} as const satisfies RateRule;

/** The one counter of an account's results, apart from its batches'. */
export const trainingResultsKey = (accountId: string): string =>
  `training-results:${accountId}`;

/**
 * Game analysis saves an account may attempt a minute, saved or refused
 * (#473, R-293): counted before the body is read, so it bounds the
 * server's check of submitted analyses.
 */
export const ANALYSIS_SAVE_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'analysis.tooManySaves',
} as const satisfies RateRule;

/** The one counter of an account's analysis saves (R-293). */
export const analysisSaveRateKey = (accountId: string): string =>
  `analysis-save:${accountId}`;

/** FIDE ID searches an account may start a minute (#316, spec decision 6). */
export const FIDE_SEARCH_RATE_LIMIT = {
  windowMs: 60_000,
  max: 10,
  reason: 'fide.tooManySearches',
} as const satisfies RateRule;

/**
 * The one counter of an account's FIDE ID searches; it names the account,
 * never the searched ID (spec decision 7).
 */
export const fideSearchRateKey = (accountId: string): string =>
  `fide-search:${accountId}`;
