/**
 * FIDE players found by name through Lichess (#316 follow-up, R-305), from
 * `GET https://lichess.org/api/fide/player?q=<name>`: the candidates a
 * player picks from before the FIDE ID search starts. Only over-the-board
 * FIDE players are looked up, never an online-play account (R-191).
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
  FIDE_PLAYER_REFUSALS,
  type FidePlayer,
  type FidePlayerRefusal,
} from './lichess-fide-player';

/** A candidate: the FIDE ID Lichess gives and what shows the player apart. */
export interface FidePlayerHit extends FidePlayer {
  readonly id: number;
}

/** The most candidates kept from an answer. */
export const FIDE_SEARCH_MAX_HITS = 10;

/** The most bytes of an answer read. */
const SEARCH_MAX_BYTES = 512 * 1024;

const INVALID = FIDE_PLAYER_REFUSALS.invalid;
const UNAVAILABLE = FIDE_PLAYER_REFUSALS.unavailable;

const hitSchema = z.object({
  id: z.number(INVALID).int(INVALID).min(1, INVALID).max(999_999_999, INVALID),
  name: z
    .string(INVALID)
    .trim()
    .min(1, INVALID)
    .max(200, INVALID)
    .regex(/^\P{Cc}+$/u, INVALID),
  federation: z.string(INVALID).regex(/^[A-Z]{3}$/, INVALID),
  title: z
    .string(INVALID)
    .regex(/^[A-Za-z]{1,4}$/, INVALID)
    .optional(),
  standard: z
    .number(INVALID)
    .int(INVALID)
    .min(0, INVALID)
    .max(4000, INVALID)
    .optional(),
});

/** An entry that does not parse is dropped; the answer must be an array. */
const answerSchema = z.array(z.unknown());

/**
 * The FIDE players whose name matches `query`, best match first, at most
 * `FIDE_SEARCH_MAX_HITS`; or a refusal: invalid when the answer is not a
 * list, unavailable when the request fails, another status comes back or the
 * answer is too large. Throws for a `query` that is empty or longer than
 * 100 characters: callers pass one the domain's name parser accepted. Fetch
 * errors are not kept: they may name the URL, which holds the name.
 */
export async function lichessFidePlayerSearch(
  fetch: Fetch,
  query: string,
  signal: AbortSignal,
): Promise<Result<FidePlayerHit[], FidePlayerRefusal>> {
  if (query.length < 1 || query.length > 100) {
    throw new RangeError('the FIDE name query is out of range');
  }
  const url = `https://lichess.org/api/fide/player?q=${encodeURIComponent(query)}`;
  const response = await answerOf(fetch, url, signal);
  if (response === undefined) return refuse(UNAVAILABLE);
  if (!response.ok) {
    discard(response);
    return refuse(UNAVAILABLE);
  }
  const text = await textOf(response, signal);
  if (text === undefined) return refuse(UNAVAILABLE);
  const list = answerSchema.safeParse(jsonOrUndefined(text));
  if (!list.success) return refuse(INVALID);
  return ok(hitsOf(list.data));
}

/** The parsed entries in order, the first `FIDE_SEARCH_MAX_HITS` of them. */
function hitsOf(entries: readonly unknown[]): FidePlayerHit[] {
  const hits: FidePlayerHit[] = [];
  for (const entry of entries) {
    const parsed = hitSchema.safeParse(entry);
    if (!parsed.success) continue;
    const { id, name, federation, title, standard } = parsed.data;
    hits.push({
      id,
      name,
      federation,
      title: title ?? null,
      standardRating: standard ?? null,
    });
    if (hits.length === FIDE_SEARCH_MAX_HITS) break;
  }
  return hits;
}

async function answerOf(
  fetch: Fetch,
  url: string,
  signal: AbortSignal,
): Promise<Response | undefined> {
  try {
    return await get(fetch, url, signal);
  } catch {
    return undefined;
  }
}

async function textOf(
  response: Response,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    return await readCappedText(
      response,
      SEARCH_MAX_BYTES,
      signal,
      'the FIDE player search answer',
    );
  } catch {
    return undefined;
  }
}
