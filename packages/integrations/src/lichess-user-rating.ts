/**
 * A Lichess user's own rating (#482, R-306), from
 * `GET https://lichess.org/api/user/{username}`: the account's slow-game
 * rating, which suggests a training pace at onboarding. Only the account
 * the player signed in with is asked; like the other Lichess clients, no
 * refusal or error text holds the username or the URL (R-191).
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
import {
  LICHESS_DEFAULT_ORIGIN,
  LICHESS_ORIGIN_INVALID,
  LICHESS_USER_ID,
  LichessUserIdError,
  lichessOriginSchema,
} from './lichess-user-games';

export interface LichessUserRatingRefusal {
  readonly reason: 'lichess.unavailable' | 'lichess.userNotFound';
}

export interface LichessUserRatingRequest {
  readonly fetch: Fetch;
  /** The Lichess user id Lichess issued: lower case, 1 to 30 characters. */
  readonly id: string;
  readonly signal: AbortSignal;
  /** The Lichess origin, a trusted value from the environment (see lichessOriginSchema). */
  readonly baseUrl?: string;
}

/** The most bytes of an answer read. */
const USER_MAX_BYTES = 512 * 1024;

const UNAVAILABLE = 'lichess.unavailable';

/** The slow-game perfs a pace is suggested from; blitz and bullet are not. */
const SLOW_PERFS = ['classical', 'rapid'] as const;

const perfSchema = z.object({
  rating: z.number().int().min(0).max(4000),
  prov: z.boolean().optional(),
});

/** Each perf is read on its own: one that does not parse is no rating. */
const userSchema = z.object({ perfs: z.record(z.string(), z.unknown()) });

/**
 * The highest settled (not provisional) classical or rapid rating of Lichess
 * user `id`, or null when it has none; or a refusal: `lichess.userNotFound`
 * for a 404, `lichess.unavailable` for another status, a network error, a
 * redirect, an answer that is too large or not the documented shape, or an
 * aborted `signal`. Throws LichessUserIdError for an `id` that is no Lichess
 * user id and RangeError for an invalid `baseUrl`, configuration errors.
 */
export async function lichessUserRating(
  request: LichessUserRatingRequest,
): Promise<Result<number | null, LichessUserRatingRefusal>> {
  const { id, signal } = request;
  if (!LICHESS_USER_ID.test(id)) throw new LichessUserIdError();
  const base = request.baseUrl ?? LICHESS_DEFAULT_ORIGIN;
  if (!lichessOriginSchema.safeParse(base).success) {
    throw new RangeError(LICHESS_ORIGIN_INVALID);
  }
  const response = await answer(request, `${base}/api/user/${id}`);
  if (response === undefined) return refuse(UNAVAILABLE);
  if (response.status === 404) {
    discard(response);
    return refuse('lichess.userNotFound');
  }
  if (!response.ok) {
    discard(response);
    return refuse(UNAVAILABLE);
  }
  try {
    const text = await readCappedText(
      response,
      USER_MAX_BYTES,
      signal,
      'the Lichess user',
    );
    const user = userSchema.safeParse(jsonOrUndefined(text));
    return user.success
      ? ok(bestSlowRating(user.data.perfs))
      : refuse(UNAVAILABLE);
  } catch {
    return refuse(UNAVAILABLE);
  }
}

/** The response, or undefined when the request failed: fetch errors may name the URL. */
async function answer(
  request: LichessUserRatingRequest,
  url: string,
): Promise<Response | undefined> {
  try {
    return await get(request.fetch, url, request.signal, {
      Accept: 'application/json',
    });
  } catch {
    return undefined;
  }
}

function bestSlowRating(
  perfs: Readonly<Record<string, unknown>>,
): number | null {
  const ratings = SLOW_PERFS.flatMap((name) => {
    const perf = perfSchema.safeParse(perfs[name]);
    return perf.success && perf.data.prov !== true ? [perf.data.rating] : [];
  });
  return ratings.length === 0 ? null : Math.max(...ratings);
}
