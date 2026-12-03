/**
 * The Lichess games import (#435): which fetched games the import wants, how
 * each becomes a game ready to store (as an upload does, with the side from
 * the Lichess ids), and how many games one press fetches. The input is
 * structural: the domain does not import the integrations package.
 */
import { ok, readSingleGame, type Result, type Side } from '@mychess/chess';
import { LICHESS_GAME_URL } from './broadcast-game';
import { importSince } from './import-period';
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
 * time is the cursor and a long game could end after a later press. The one
 * owner of this rule: the client asks Lichess for these perfs (its `perfType`
 * query) and the decision keeps only these, a perf not named is ignored.
 */
export const LICHESS_IMPORTED_PERFS: readonly string[] = [
  'blitz',
  'rapid',
  'classical',
];

const LICHESS_GAME = new RegExp(LICHESS_GAME_URL);

const isWanted = (game: LichessGameInput): boolean =>
  game.rated &&
  game.variant === 'standard' &&
  LICHESS_IMPORTED_PERFS.includes(game.perf);

/** What one press fetches: `since` in epoch milliseconds, `max` games. */
export interface LichessImportWindow {
  readonly since: number;
  readonly max: number;
}

/**
 * What one press fetches (R-284, R-296): never a game older than twelve
 * months before `now`. The first time (no cursor) the last 200 games since
 * then; later up to 1000 games after the cursor (the creation time of the
 * newest game fetched), or since then when the cursor is older.
 */
export function lichessImportWindow(
  cursor: Date | null,
  now: Date,
): LichessImportWindow {
  const floor = importSince(now).getTime();
  return cursor === null
    ? { since: floor, max: LICHESS_FIRST_IMPORT }
    : {
        since: Math.max(cursor.getTime() + 1, floor),
        max: LICHESS_LATER_IMPORT,
      };
}

/** What a fetched batch of games comes to. */
interface LichessBatchDecision extends GameIntake {
  /** Games not asked for (not rated, a variant, a perf not imported). */
  readonly ignored: number;
  /**
   * Where the import cursor goes: the newest creation time of ALL the games
   * fetched, the ignored included, so an ignored or a later deleted game
   * never returns. Null when nothing was fetched: leave the cursor alone.
   */
  readonly cursor: Date | null;
  /**
   * The fetch came back full, so older or newer games may remain: the lines
   * Lichess sent (games parsed and lines dropped) reached the window's max.
   */
  readonly atLimit: boolean;
}

/**
 * Decides one fetched batch (#435): which games the import wants (ignored
 * ones are only counted, never listed as not stored), each wanted game as
 * ready to store or not stored, the cursor target and whether the window
 * was filled. `dropped` is the count of lines the client could not parse.
 * Whether the cursor may then move depends on the room left (`cursorMayAdvance`).
 */
export function decideLichessBatch(request: {
  readonly games: readonly LichessGameInput[];
  readonly dropped: number;
  readonly username: string;
  readonly window: Pick<LichessImportWindow, 'max'>;
}): LichessBatchDecision {
  const { games, dropped, username, window } = request;
  const keep = games.filter(isWanted);
  return {
    ...intakeLichessGames(keep, username),
    ignored: games.length - keep.length,
    cursor: newestCreation(games),
    atLimit: games.length + dropped >= window.max,
  };
}

function newestCreation(games: readonly LichessGameInput[]): Date | null {
  if (games.length === 0) return null;
  return new Date(Math.max(...games.map((game) => game.createdAt)));
}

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
 * Decides every wanted game as an upload's games are: ready to store as
 * played from the side whose Lichess id is `username` (neither or both:
 * `game.sideUnknown`), or not stored with the reason. Games are numbered by
 * their place in the list. The fingerprint is an upload's, so a game
 * uploaded as a PGN and later imported is the same game, stored once.
 */
function intakeLichessGames(
  games: readonly LichessGameInput[],
  username: string,
): GameIntake {
  const ready: GameToStore[] = [];
  const refused: GameNotStored[] = [];
  games.forEach((input, i) => {
    const decided = intakeOne(input, i + 1, username);
    if (decided.ok) ready.push(decided.value);
    else refused.push(decided.refusal);
  });
  return { ready, refused };
}
