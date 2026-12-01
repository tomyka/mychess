/**
 * The Lichess games import (#435): which fetched games the import wants, how
 * each becomes a game ready to store (as an upload does, with the side from
 * the Lichess ids), and how many games one press fetches. The input is
 * structural: the domain does not import the integrations package.
 */
import { ok, readSingleGame, type Result, type Side } from '@mychess/chess';
import { LICHESS_GAME_URL } from './broadcast-game';
import {
  decide,
  playersOf,
  skippedEntry,
  type GameIntake,
  type GameNotStored,
  type GameToStore,
} from './game-intake';

/** A game as the Lichess client fetched it. */
export interface LichessGameInput {
  readonly id: string;
  readonly pgn: string;
  /** Epoch milliseconds. */
  readonly createdAt: number;
  readonly whiteId: string | null;
  readonly blackId: string | null;
  readonly variant: string;
  readonly perf: string;
  readonly rated: boolean;
}

/** The first press takes the last games, later ones the games since. */
const LICHESS_FIRST_IMPORT = 200;
const LICHESS_LATER_IMPORT = 1000;

/**
 * The perfs the import takes (owner, 2026-12-01): blitz, rapid and classical.
 * Bullet, ultraBullet and correspondence are not imported, as a game's start
 * time is the cursor and a long game could end after a later press. An
 * allow-list: a perf not named here is ignored. This is the guard of the
 * client's `perfType` query, its transport form.
 */
const IMPORTED_PERFS: readonly string[] = ['blitz', 'rapid', 'classical'];

const LICHESS_GAME = new RegExp(LICHESS_GAME_URL);

const isWanted = (game: LichessGameInput): boolean =>
  game.rated &&
  game.variant === 'standard' &&
  IMPORTED_PERFS.includes(game.perf);

/**
 * The games the import keeps, in their order, and how many it ignored: those
 * not rated, not standard chess or not of an imported perf (owner decision).
 * The ignored are only counted, never listed as not stored.
 */
export function lichessGamesToImport(games: readonly LichessGameInput[]): {
  readonly keep: readonly LichessGameInput[];
  readonly ignored: number;
} {
  const keep = games.filter(isWanted);
  return { keep, ignored: games.length - keep.length };
}

/**
 * What one press fetches: the last 200 games the first time (no cursor), up
 * to 1000 games after the cursor (the creation time of the newest game
 * fetched) later; `since` is in epoch milliseconds.
 */
export function lichessImportWindow(cursor: Date | null): {
  readonly since: number | null;
  readonly max: number;
} {
  return cursor === null
    ? { since: null, max: LICHESS_FIRST_IMPORT }
    : { since: cursor.getTime() + 1, max: LICHESS_LATER_IMPORT };
}

/** Whether a fetch came back full, so older or newer games may remain. */
export const lichessLimitHit = (fetched: number, max: number): boolean =>
  fetched >= max;

/**
 * The cursor after a fetch: the newest creation time of ALL the games, the
 * ignored ones included, so an ignored or a later deleted game never returns;
 * null when nothing was fetched, which changes nothing.
 */
export function lichessCursorAfter(
  games: readonly Pick<LichessGameInput, 'createdAt'>[],
): Date | null {
  if (games.length === 0) return null;
  return new Date(Math.max(...games.map((game) => game.createdAt)));
}

/**
 * Whether the cursor may move past a fetch: only when no game ready to store
 * was left out for lack of room (`leftOut`, their numbers), so the left-out
 * games are fetched again on a later press, after the player made room.
 */
export const lichessCursorMayAdvance = (leftOut: readonly number[]): boolean =>
  leftOut.length === 0;

/**
 * The address of a Lichess game by its id, or null when the id would make no
 * address safe as a link target (LICHESS_GAME_URL).
 */
export function lichessGameAddress(id: string): string | null {
  const address = `https://lichess.org/${id}`;
  return LICHESS_GAME.test(address) ? address : null;
}

/** The side whose Lichess id is `username`; null when neither or both are. */
function sideById(game: LichessGameInput, username: string): Side | null {
  const white = game.whiteId === username;
  const black = game.blackId === username;
  if (white === black) return null;
  return white ? 'white' : 'black';
}

/** One fetched game as ready to store or as not stored, by its number. */
function intakeOne(
  input: LichessGameInput,
  game: number,
  username: string,
): Result<GameToStore, GameNotStored> {
  const read = readSingleGame(input.pgn, game);
  if (!read.ok) return { ok: false, refusal: skippedEntry(read.refusal) };
  const players = playersOf(read.value);
  const taken = decide(read.value, sideById(input, username), {
    source: 'lichess',
    sourceGameId: input.id,
  });
  return taken.ok
    ? ok({ game, players, ...taken.value })
    : { ok: false, refusal: { game, players, reason: taken.refusal.reason } };
}

/**
 * Decides every fetched game as an upload's games are: ready to store as
 * played from the side whose Lichess id is `username` (neither or both:
 * `game.sideUnknown`), or not stored with the reason. Games are numbered by
 * their place in the list. The fingerprint is an upload's, so a game
 * uploaded as a PGN and later imported is the same game, stored once.
 */
export function intakeLichessGames(request: {
  readonly games: readonly LichessGameInput[];
  readonly username: string;
}): GameIntake {
  const ready: GameToStore[] = [];
  const refused: GameNotStored[] = [];
  request.games.forEach((input, i) => {
    const decided = intakeOne(input, i + 1, request.username);
    if (decided.ok) ready.push(decided.value);
    else refused.push(decided.refusal);
  });
  return { ready, refused };
}
