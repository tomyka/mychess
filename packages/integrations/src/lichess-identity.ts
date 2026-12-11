/**
 * The Lichess identity behind a sign-in's access token (R-83, #455), from
 * `GET https://lichess.org/api/account` and `/api/account/email` (scope
 * `email:read`). The token is sent only to Lichess; like the other Lichess
 * clients, no refusal holds the token, the account or the URL (R-191).
 */
import { ok, refuse, type Result } from '@mychess/chess';
import { z } from 'zod';
import {
  discard,
  get,
  jsonOrUndefined,
  readCappedText,
  type Fetch,
} from './http';

export interface LichessIdentity {
  /** The id Lichess issued: the account's lower-case name. */
  readonly id: string;
  /** The name as the player writes it. */
  readonly username: string;
  /** The account's email; Lichess does not say whether it is verified. */
  readonly email: string;
}

export interface LichessIdentityRefusal {
  readonly reason: 'lichess.unavailable';
}

export interface LichessIdentityRequest {
  readonly fetch: Fetch;
  readonly accessToken: string;
  readonly signal: AbortSignal;
}

const LICHESS = 'https://lichess.org';

/** The most bytes of either answer read. */
const ANSWER_MAX_BYTES = 64 * 1024;

const accountSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
});
const emailSchema = z.object({ email: z.string().min(1) });

const UNAVAILABLE = refuse('lichess.unavailable' as const);

/**
 * The account and email behind `accessToken`, or `lichess.unavailable` for
 * a refused token, another status, a network error, a redirect, an answer
 * that is too large or not the documented shape, an account without an
 * email, or an aborted `signal`.
 */
export async function lichessIdentity(
  request: LichessIdentityRequest,
): Promise<Result<LichessIdentity, LichessIdentityRefusal>> {
  const [account, email] = await Promise.all([
    readJson(request, '/api/account'),
    readJson(request, '/api/account/email'),
  ]);
  const a = accountSchema.safeParse(account);
  const e = emailSchema.safeParse(email);
  if (!a.success || !e.success) return UNAVAILABLE;
  return ok({ id: a.data.id, username: a.data.username, email: e.data.email });
}

/** One answer as JSON, or undefined however it fails: errors may name the URL. */
async function readJson(
  { fetch, accessToken, signal }: LichessIdentityRequest,
  path: string,
): Promise<unknown> {
  try {
    const response = await get(fetch, `${LICHESS}${path}`, signal, {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    });
    if (!response.ok) {
      discard(response);
      return undefined;
    }
    return jsonOrUndefined(
      await readCappedText(
        response,
        ANSWER_MAX_BYTES,
        signal,
        'the Lichess account',
      ),
    );
  } catch {
    return undefined;
  }
}
