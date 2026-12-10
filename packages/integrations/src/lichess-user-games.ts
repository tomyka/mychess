/**
 * A Lichess user's own games (#435), from
 * `GET https://lichess.org/api/games/user/{username}`, an ndjson stream with
 * one game per line, the PGN inside. Every line is parsed with zod; a line
 * that does not parse is counted and dropped, never trusted. Like the FIDE
 * client, no refusal or error text holds the username or the URL (R-191).
 */
import { ok, refuse, type Result } from '@mychess/chess';
import { z } from 'zod';
import { cappedLines } from './capped-lines';
import {
  discard,
  get,
  jsonOrUndefined,
  readBody,
  utf8Text,
  type Fetch,
} from './http';

export interface LichessGame {
  /** The Lichess game id, 8 characters. */
  readonly id: string;
  /** When the game was created, in ms since the epoch. */
  readonly createdAt: number;
  readonly pgn: string;
  /** The lower-case Lichess user id; null for an AI or anonymous side. */
  readonly whiteId: string | null;
  readonly blackId: string | null;
  /** `standard` for standard chess. */
  readonly variant: string;
  /** `blitz`, `rapid`, ... */
  readonly perf: string;
  readonly rated: boolean;
}

export interface LichessGamesRefusal {
  readonly reason: 'lichess.unavailable' | 'lichess.userNotFound';
}

export interface LichessGamesResult {
  /** The games as Lichess gave them, newest first. */
  readonly games: readonly LichessGame[];
  /** The lines that were no game, as bad JSON, a wrong shape or too long. */
  readonly dropped: number;
}

export interface LichessGamesRequest {
  readonly fetch: Fetch;
  /** The Lichess user id Lichess issued: lower case, 1 to 30 characters. */
  readonly id: string;
  /** Only games created at or after this many ms since the epoch. */
  readonly since: number | null;
  /** The most games asked for. */
  readonly max: number;
  /**
   * The perfs asked for (`perfType`): lower-case words such as `blitz`, at
   * least one. The caller owns which perfs; the client has no default.
   */
  readonly perfTypes: readonly string[];
  readonly signal: AbortSignal;
  /**
   * The Lichess origin, `https://lichess.org` unless given: a trusted value
   * from the server's environment (a fake in the E2E), never user input.
   * An https origin, or an http one on this machine; see lichessOriginSchema.
   */
  readonly baseUrl?: string;
}

export const LICHESS_ORIGIN_INVALID = 'the Lichess base URL is invalid';

/**
 * An origin the games client may be pointed at: an https host with an
 * optional port, or http on 127.0.0.1 or localhost (a fake in tests); no
 * path, query, credentials or trailing slash. The server's environment
 * parses LICHESS_API_URL with it too.
 */
export const lichessOriginSchema = z
  .string(LICHESS_ORIGIN_INVALID)
  .regex(
    /^(https:\/\/[a-z0-9][a-z0-9.-]*|http:\/\/(127\.0\.0\.1|localhost))(:[0-9]{1,5})?$/,
    LICHESS_ORIGIN_INVALID,
  );

export const LICHESS_DEFAULT_ORIGIN = 'https://lichess.org';
const DEFAULT_ORIGIN = LICHESS_DEFAULT_ORIGIN;

/** The most bytes of the stream read. */
const GAMES_MAX_BYTES = 10 * 1024 * 1024;

/** The longest line read; a longer one is dropped, never held in memory. */
const LINE_MAX_CHARS = 256 * 1024;

/** A user id as Lichess issues it: lower case, 1 to 30 characters. */
export const LICHESS_USER_ID = /^[a-z0-9][a-z0-9_-]{0,29}$/;
const USER_ID = LICHESS_USER_ID;

/**
 * The id is no Lichess user id. A RangeError, so existing callers keep
 * working, but a class of its own: a bad base URL is a RangeError too and
 * must not read as a bad id. The message names no id (R-191).
 */
export class LichessUserIdError extends RangeError {
  constructor() {
    super('the Lichess user id is invalid');
    this.name = 'LichessUserIdError';
  }
}

const UNAVAILABLE = 'lichess.unavailable';

/** What the errors call the stream, without the username. */
const STREAM = 'the Lichess games stream';

const PERF_TYPE = /^[a-z]+$/;

/**
 * The query's fixed tail, after `max`: newest first, the PGN in the JSON line,
 * with the opening and tags, no clocks or evaluations. `rated=true` and the
 * perf types (the caller's, the domain's list) come before `max`.
 */
const QUERY_AFTER_MAX =
  'sort=dateDesc&pgnInJson=true&opening=true&tags=true&clocks=false&evals=false';

const side = z.object({ user: z.object({ id: z.string() }).optional() });

const gameSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{8}$/),
  createdAt: z.number().int().nonnegative(),
  rated: z.boolean(),
  variant: z.string().min(1),
  perf: z.string().min(1),
  pgn: z.string().min(1),
  players: z.object({ white: side, black: side }),
});

/**
 * The games of Lichess user `id`, or a refusal: `lichess.userNotFound` for a
 * 404, `lichess.unavailable` for another status, a network error, a redirect,
 * a stream past 10 MB or an aborted `signal`. Throws LichessUserIdError for
 * an `id` that is no Lichess user id (callers pass one Lichess issued) and
 * RangeError for an invalid `baseUrl` or for `perfTypes` that are empty or
 * not lower-case words, configuration errors.
 */
export async function lichessUserGames(
  request: LichessGamesRequest,
): Promise<Result<LichessGamesResult, LichessGamesRefusal>> {
  const { id, signal, perfTypes } = request;
  if (!USER_ID.test(id)) throw new LichessUserIdError();
  if (perfTypes.length === 0 || !perfTypes.every((p) => PERF_TYPE.test(p))) {
    throw new RangeError('the Lichess perf types are invalid');
  }
  if (
    !lichessOriginSchema.safeParse(request.baseUrl ?? DEFAULT_ORIGIN).success
  ) {
    throw new RangeError(LICHESS_ORIGIN_INVALID);
  }
  const response = await answer(request);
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
    return ok(await readGames(response, signal));
  } catch {
    return refuse(UNAVAILABLE);
  }
}

/**
 * The endpoint's response, or undefined when the request failed: fetch
 * errors may name the URL, which holds the username, so they are not kept.
 */
async function answer(
  request: LichessGamesRequest,
): Promise<Response | undefined> {
  const { fetch, id, since, max, perfTypes, signal } = request;
  const { baseUrl = DEFAULT_ORIGIN } = request;
  const from = since === null ? '' : `&since=${String(since)}`;
  const perfs = `rated=true&perfType=${perfTypes.join(',')}`;
  const query = `${perfs}&max=${String(max)}&${QUERY_AFTER_MAX}${from}`;
  const url = `${baseUrl}/api/games/user/${id}?${query}`;
  try {
    return await get(fetch, url, signal, { Accept: 'application/x-ndjson' });
  } catch {
    return undefined;
  }
}

async function readGames(
  response: Response,
  signal: AbortSignal,
): Promise<LichessGamesResult> {
  const body = readBody(response, GAMES_MAX_BYTES, signal, STREAM);
  const games: LichessGame[] = [];
  let dropped = 0;
  for await (const line of cappedLines(utf8Text(body.chunks), LINE_MAX_CHARS)) {
    if (!line.truncated && line.text.trim() === '') continue;
    const game = line.truncated ? undefined : parseGame(line.text);
    if (game === undefined) dropped += 1;
    else games.push(game);
  }
  return { games, dropped };
}

function parseGame(line: string): LichessGame | undefined {
  const parsed = gameSchema.safeParse(jsonOrUndefined(line));
  if (!parsed.success) return undefined;
  const { id, createdAt, rated, variant, perf, pgn, players } = parsed.data;
  return {
    id,
    createdAt,
    pgn,
    whiteId: userId(players.white),
    blackId: userId(players.black),
    variant,
    perf,
    rated,
  };
}

/** The lower-case user id of a side; null for an AI or anonymous player. */
function userId(player: z.infer<typeof side>): string | null {
  return player.user?.id.toLowerCase() ?? null;
}
