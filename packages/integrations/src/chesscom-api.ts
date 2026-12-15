/**
 * What the Chess.com clients share (#436): the public API's origin, the
 * usernames they ask for, and one JSON request under the shared HTTP rules
 * (http.ts), read with a byte cap and turned into a refusal the domain can
 * name. The API is public and needs no key; requests run one after another,
 * as Chess.com asks. Like the Lichess clients, no refusal or error text
 * holds the username or the URL (R-191).
 */
import { ok, refuse, type Result } from '@mychess/chess';
import { apiOriginSchema } from './api-origin';
import {
  discard,
  get,
  jsonOrUndefined,
  readCappedText,
  TooLargeError,
  type Fetch,
} from './http';

export interface ChesscomRefusal {
  readonly reason: 'chesscom.unavailable' | 'chesscom.userNotFound';
}

/** What every Chess.com request takes. */
export interface ChesscomRequest {
  readonly fetch: Fetch;
  /** The Chess.com username, as the player typed it or as it was linked. */
  readonly username: string;
  readonly signal: AbortSignal;
  /**
   * The Chess.com API origin, `https://api.chess.com` unless given: a
   * trusted value from the server's environment (a fake in the E2E), never
   * user input; see chesscomOriginSchema.
   */
  readonly baseUrl?: string;
}

const CHESSCOM_ORIGIN_INVALID = 'the Chess.com base URL is invalid';

/** An origin the Chess.com clients may be pointed at (api-origin.ts). */
export const chesscomOriginSchema = apiOriginSchema(CHESSCOM_ORIGIN_INVALID);

const DEFAULT_ORIGIN = 'https://api.chess.com';

/**
 * A username safe in the API's path: letters, digits, `_` and `-`, 1 to 50
 * characters. Chess.com's own rule is narrower; this only keeps the URL
 * whole, and Chess.com answers 404 for a name it does not know.
 */
const USERNAME = /^[A-Za-z0-9_-]{1,50}$/;

/**
 * The username is none the API path may carry. A RangeError, as a bad base
 * URL is, but a class of its own; the message names no username (R-191).
 */
export class ChesscomUsernameError extends RangeError {
  constructor() {
    super('the Chess.com username is invalid');
    this.name = 'ChesscomUsernameError';
  }
}

const UNAVAILABLE = refuse('chesscom.unavailable' as const);

/**
 * The base of the player's API paths, `{origin}/pub/player/{username}` in
 * lower case. Throws ChesscomUsernameError for a username the path may not
 * carry and RangeError for an invalid base URL, configuration errors.
 */
export function playerBase(request: ChesscomRequest): string {
  if (!USERNAME.test(request.username)) throw new ChesscomUsernameError();
  const origin = request.baseUrl ?? DEFAULT_ORIGIN;
  if (!chesscomOriginSchema.safeParse(origin).success) {
    throw new RangeError(CHESSCOM_ORIGIN_INVALID);
  }
  return `${origin}/pub/player/${request.username.toLowerCase()}`;
}

/** An answer past its byte cap, for a caller that passes over it. */
export const TOO_LARGE = { reason: 'chesscom.tooLarge' } as const;

/** A refusal, or an answer past its byte cap. */
type CappedRefusal = ChesscomRefusal | typeof TOO_LARGE;

/**
 * The JSON at `url`, at most `maxBytes` of it: `chesscom.userNotFound` for a
 * 404, `chesscom.unavailable` for another status that is not 2xx (429 and
 * 5xx among them), a network error, a redirect, an answer past the cap or
 * not JSON, or an aborted `signal`. Errors may name the URL, which holds
 * the username, so none is kept.
 */
export async function chesscomJson(
  request: Pick<ChesscomRequest, 'fetch' | 'signal'>,
  url: string,
  maxBytes: number,
): Promise<Result<unknown, ChesscomRefusal>> {
  const answer = await chesscomCappedJson(request, url, maxBytes);
  if (answer.ok) return answer;
  const { refusal } = answer;
  return refusal.reason === TOO_LARGE.reason
    ? UNAVAILABLE
    : { ok: false, refusal };
}

/**
 * The JSON at `url` as `chesscomJson` reads it, but an answer past
 * `maxBytes` is TOO_LARGE, not unavailable.
 */
export async function chesscomCappedJson(
  request: Pick<ChesscomRequest, 'fetch' | 'signal'>,
  url: string,
  maxBytes: number,
): Promise<Result<unknown, CappedRefusal>> {
  try {
    return await readJson(request, url, maxBytes);
  } catch (error) {
    return error instanceof TooLargeError
      ? { ok: false, refusal: TOO_LARGE }
      : UNAVAILABLE;
  }
}

/** The JSON at `url`; throws as the request or the read fails. */
async function readJson(
  request: Pick<ChesscomRequest, 'fetch' | 'signal'>,
  url: string,
  maxBytes: number,
): Promise<Result<unknown, ChesscomRefusal>> {
  const { fetch, signal } = request;
  const response = await get(fetch, url, signal, {
    Accept: 'application/json',
  });
  if (response.status === 404) {
    discard(response);
    return refuse('chesscom.userNotFound');
  }
  if (!response.ok) {
    discard(response);
    return UNAVAILABLE;
  }
  const text = await readCappedText(response, maxBytes, signal, 'Chess.com');
  const json = jsonOrUndefined(text);
  return json === undefined ? UNAVAILABLE : ok(json);
}
