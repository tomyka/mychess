/**
 * A Chess.com player's own games (#436), from the public monthly archives:
 * `GET .../pub/player/{username}/games/archives` lists the months, and
 * `GET .../pub/player/{username}/games/{YYYY}/{MM}` holds a month's games.
 * The months are read one after another (Chess.com asks for serial
 * access), newest first, back to the month of `since`, stopping once the
 * months read hold `max` games the caller wants. Every game is parsed with
 * zod; one that does not parse is counted and dropped, never trusted.
 */
import { ok, type Result } from '@mychess/chess';
import { z } from 'zod';
import {
  chesscomCappedJson,
  chesscomJson,
  playerBase,
  TOO_LARGE,
  type ChesscomRefusal,
  type ChesscomRequest,
} from './chesscom-api';

export interface ChesscomGame {
  /** The game's page on Chess.com. */
  readonly url: string;
  readonly pgn: string;
  /** When the game ended, in ms since the epoch. */
  readonly endTime: number;
  readonly rated: boolean;
  /** `chess` for standard chess. */
  readonly rules: string;
  /** Chess.com's own class: `bullet`, `blitz`, `rapid` or `daily`. */
  readonly timeClass: string;
  /** The time control as Chess.com writes it, such as `180+2` or `1/86400`. */
  readonly timeControl: string;
  /** The start position's FEN; null when Chess.com gave none. */
  readonly initialSetup: string | null;
  /** The usernames of the two sides, as Chess.com writes them. */
  readonly white: string;
  readonly black: string;
}

export interface ChesscomGamesResult {
  /** The games that ended at or after `since`, newest first. */
  readonly games: readonly ChesscomGame[];
  /** The games of the months read that did not parse. */
  readonly dropped: number;
  /** The months passed over: each archive was larger than the most read of one month. */
  readonly skippedMonths: number;
}

/** One month's games since `since`, and the count of those that did not parse. */
interface MonthRead {
  readonly games: readonly ChesscomGame[];
  readonly dropped: number;
  /** The month's archive was past MONTH_MAX_BYTES, so none of it was read. */
  readonly skipped: boolean;
}

/** A month passed over. */
const SKIPPED: MonthRead = { games: [], dropped: 0, skipped: true };

export interface ChesscomGamesRequest extends ChesscomRequest {
  /** Only games that ended at or after this many ms since the epoch. */
  readonly since: number;
  /** Stop once the months read hold this many wanted games. */
  readonly max: number;
  /** Which games count towards `max`: the caller's rule (the domain's). */
  readonly wanted: (game: ChesscomGame) => boolean;
}

/** The most bytes of the archive list read. */
const ARCHIVES_MAX_BYTES = 256 * 1024;

/** The most bytes of one month read. */
const MONTH_MAX_BYTES = 10 * 1024 * 1024;

const archivesSchema = z.object({ archives: z.array(z.string()) });

const monthSchema = z.object({ games: z.array(z.unknown()) });

/** A month's place in its archive URL: `/games/2026/11` at its end. */
const MONTH_IN_URL = /\/games\/(\d{4})\/(\d{2})$/;

const side = z.object({ username: z.string().min(1) });

const gameSchema = z.object({
  url: z.string().min(1),
  pgn: z.string().min(1),
  end_time: z.number().int().nonnegative(),
  rated: z.boolean(),
  rules: z.string().min(1),
  time_class: z.string().min(1),
  time_control: z.string(),
  initial_setup: z.string().optional(),
  white: side,
  black: side,
});

/** A month of the archive: its year and its month, 1 to 12. */
interface Month {
  readonly year: number;
  readonly month: number;
}

/** The first instant after `month`, in ms since the epoch. */
const endOf = ({ year, month }: Month): number => Date.UTC(year, month, 1);

/**
 * The games of `username` that ended at or after `since`, newest first, or
 * a refusal: `chesscom.userNotFound` for a 404, `chesscom.unavailable` for
 * another failed request. A month URL is read for its year and month only;
 * the request is built on the configured origin, never on the URL given.
 * Throws for a username the path may not carry or an invalid base URL.
 */
export async function chesscomGames(
  request: ChesscomGamesRequest,
): Promise<Result<ChesscomGamesResult, ChesscomRefusal>> {
  const base = playerBase(request);
  const listed = await chesscomJson(
    request,
    `${base}/games/archives`,
    ARCHIVES_MAX_BYTES,
  );
  if (!listed.ok) return listed;
  const archives = archivesSchema.safeParse(listed.value);
  if (!archives.success) return { ok: false, refusal: UNAVAILABLE };
  return walk(request, base, monthsSince(archives.data.archives, request));
}

const UNAVAILABLE: ChesscomRefusal = { reason: 'chesscom.unavailable' };

/** The listed months that may hold a game since `since`, newest first. */
function monthsSince(
  urls: readonly string[],
  { since }: Pick<ChesscomGamesRequest, 'since'>,
): Month[] {
  return urls
    .flatMap((url): Month[] => {
      const match = MONTH_IN_URL.exec(url);
      if (match === null) return [];
      const month = { year: Number(match[1]), month: Number(match[2]) };
      return month.month >= 1 && month.month <= 12 ? [month] : [];
    })
    .filter((month) => endOf(month) > since)
    .sort((a, b) => endOf(b) - endOf(a));
}

/** Reads the months one after another until enough wanted games are held. */
async function walk(
  request: ChesscomGamesRequest,
  base: string,
  months: readonly Month[],
): Promise<Result<ChesscomGamesResult, ChesscomRefusal>> {
  const games: ChesscomGame[] = [];
  let dropped = 0;
  let skippedMonths = 0;
  for (const month of months) {
    const read = await readMonth(request, base, month);
    if (!read.ok) return read;
    games.push(...read.value.games);
    dropped += read.value.dropped;
    if (read.value.skipped) skippedMonths += 1;
    if (games.filter(request.wanted).length >= request.max) break;
  }
  games.sort((a, b) => b.endTime - a.endTime);
  return ok({ games, dropped, skippedMonths });
}

const twoDigits = (n: number): string => String(n).padStart(2, '0');

/**
 * One month's games since `since`, and the count of those that did not
 * parse; TOO_LARGE for an archive past MONTH_MAX_BYTES, which the walk
 * passes over and counts rather than failing the import (#502).
 */
async function readMonth(
  request: ChesscomGamesRequest,
  base: string,
  month: Month,
): Promise<Result<MonthRead, ChesscomRefusal>> {
  const url = `${base}/games/${String(month.year)}/${twoDigits(month.month)}`;
  const answer = await chesscomCappedJson(request, url, MONTH_MAX_BYTES);
  if (!answer.ok) {
    const { refusal } = answer;
    return refusal.reason === TOO_LARGE.reason
      ? ok(SKIPPED)
      : { ok: false, refusal };
  }
  const parsed = monthSchema.safeParse(answer.value);
  if (!parsed.success) return { ok: false, refusal: UNAVAILABLE };
  const games: ChesscomGame[] = [];
  let dropped = 0;
  for (const raw of parsed.data.games) {
    const game = parseGame(raw);
    if (game === undefined) dropped += 1;
    else if (game.endTime >= request.since) games.push(game);
  }
  return ok({ games, dropped, skipped: false });
}

function parseGame(raw: unknown): ChesscomGame | undefined {
  const parsed = gameSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const game = parsed.data;
  return {
    url: game.url,
    pgn: game.pgn,
    endTime: game.end_time * 1000,
    rated: game.rated,
    rules: game.rules,
    timeClass: game.time_class,
    timeControl: game.time_control,
    initialSetup: game.initial_setup ?? null,
    white: game.white.username,
    black: game.black.username,
  };
}
