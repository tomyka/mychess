/**
 * The Lichess games import (#435): which fetched games the import wants, how
 * each becomes a game ready to store (as an upload does, with the side from
 * the Lichess ids), and how many games one press fetches. The input is
 * structural: the domain does not import the integrations package.
 */
import {
  gameFingerprint,
  ok,
  readSingleGame,
  refuse,
  type ReadGame,
  type Result,
  type Side,
} from '@mychess/chess';
import {
  playersOf,
  skippedEntry,
  valueOf,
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

const IGNORED_PERFS: readonly string[] = ['bullet', 'ultraBullet'];

const isWanted = (game: LichessGameInput): boolean =>
  game.rated &&
  game.variant === 'standard' &&
  !IGNORED_PERFS.includes(game.perf);

/**
 * The games the import keeps, in their order, and how many it ignored: those
 * not rated, not standard chess or bullet (owner decision). The ignored are
 * only counted, never listed as not stored.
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
 * to 1000 games after the cursor (epoch milliseconds of the newest game
 * stored) later.
 */
export function lichessImportWindow(cursor: number | null): {
  readonly since: number | null;
  readonly max: number;
} {
  return cursor === null
    ? { since: null, max: LICHESS_FIRST_IMPORT }
    : { since: cursor + 1, max: LICHESS_LATER_IMPORT };
}

/** Whether a fetch came back full, so older or newer games may remain. */
export const lichessLimitHit = (fetched: number, max: number): boolean =>
  fetched >= max;

/** The side whose Lichess id is `username`; null when neither or both are. */
function sideById(game: LichessGameInput, username: string): Side | null {
  const white = game.whiteId === username;
  const black = game.blackId === username;
  if (white === black) return null;
  return white ? 'white' : 'black';
}

/** One read game: its stored fields with its fingerprint, or the refusal. */
function take(
  read: ReadGame,
  input: LichessGameInput,
  username: string,
): Result<
  Pick<GameToStore, 'value' | 'fingerprint'>,
  Pick<GameNotStored, 'reason'>
> {
  const side = sideById(input, username);
  if (side === null) return refuse('game.sideUnknown');
  const value = valueOf(read, side, {
    source: 'lichess',
    sourceGameId: input.id,
  });
  if (!value.ok) return value;
  return ok({ value: value.value, fingerprint: gameFingerprint(read) });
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
  const taken = take(read.value, input, username);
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
