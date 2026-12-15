import 'server-only';
// My games' use cases (#434): adding games from a PGN text, listing, showing,
// flipping the side of and removing a player's own games. Every function is
// scoped to the account, and the db queries filter by owner again. The rules
// (which side, what a game may hold, the room left) live in the domain; this
// file reads the text, asks the domain game by game, stores, and reports.
import {
  gamePositions,
  gameSpeed,
  openingFamily,
  PGN_LIMITS,
  otherSide,
  readGames,
  storedMainLine,
  type GamePosition,
  type GameSkipped,
  type GameSpeed,
  type ImportRefusal,
  type LimitRefusal,
  type Side,
} from '@mychess/chess';
import {
  addImportedGames,
  countImportedGames,
  countRateLimited,
  deleteImportedGame,
  getImportedGame,
  listImportedGames,
  openingCounts,
  playerGameSpeeds,
  setImportedGamePlayed,
  setImportedGameSide,
  syncGameTraining,
  type AddedGames,
  type StoredGame,
} from '@mychess/db';
import {
  GAMES_ADD_RATE_LIMIT,
  gamesAddRateKey,
  gamesShown,
  intakeGames,
  notStoredGames,
  otherPlayed,
  outcomeFor,
  roomLeft,
  type Account,
  type GameNotStored,
  type GamePlayed,
  type GameToStore,
  type PlayerOutcome,
} from '@mychess/domain';
import { z } from 'zod';
import { getDb } from './db';
import { refusalOf } from './parse-refusal';

const PGN_UNREADABLE = 'pgn.unreadable';
const PGN_TOO_LARGE = 'pgn.tooLarge' satisfies LimitRefusal['reason'];

export type { GameNotStored };

/** What an upload came to, shown after it. */
export interface AddGamesSummary {
  readonly added: number;
  readonly duplicates: number;
  /** In game order. */
  readonly notStored: readonly GameNotStored[];
  /** How many more games the player may keep. */
  readonly slotsLeft: number;
}

/** Why an upload is refused as a whole: a message-catalogue key. */
export type AddGamesRefusalReason =
  | ImportRefusal['reason']
  | typeof GAMES_ADD_RATE_LIMIT.reason
  | typeof PGN_UNREADABLE;

/** An upload refused as a whole: the reason, and the limit when it is one. */
interface AddGamesRefusal {
  readonly reason: AddGamesRefusalReason;
  readonly limit?: number;
}

export type AddGamesOutcome =
  | { readonly ok: true; readonly summary: AddGamesSummary }
  | { readonly ok: false; readonly refusal: AddGamesRefusal };

/**
 * The longest text the form field may carry, in characters: twice the byte
 * limit, since the text arrives as a form field; the action re-checks the real
 * byte limit through `readGames`.
 */
const FORM_TEXT_MAX = PGN_LIMITS.bytes * 2;

const addInputSchema = z.object({
  text: z.string(PGN_UNREADABLE).max(FORM_TEXT_MAX, PGN_TOO_LARGE),
  side: z.enum(['auto', 'white', 'black'], PGN_UNREADABLE),
});

const refuse = (refusal: AddGamesRefusal): AddGamesOutcome => ({
  ok: false,
  refusal,
});

/**
 * Adds the games of an uploaded text to the account's My games. Counted on
 * the account's own upload counter before the text is read; the text is
 * parsed and checked against its limits (R-66) on the server whatever the
 * browser did. Games that cannot be stored are listed with the reason, the
 * rest are stored.
 */
export async function addGames(
  account: Account,
  input: unknown,
  now: Date,
  names: readonly string[],
): Promise<AddGamesOutcome> {
  const request = addInputSchema.safeParse(input);
  if (!request.success) {
    return refuse({
      reason: refusalOf(request.error, [PGN_TOO_LARGE], PGN_UNREADABLE),
    });
  }
  const counted = await countRateLimited(
    getDb(),
    gamesAddRateKey(account.id),
    GAMES_ADD_RATE_LIMIT,
    now,
  );
  if (!counted.ok) return refuse(counted.refusal);
  const read = readGames(request.data.text);
  if (!read.ok) return refuse(read.refusal);
  const { skipped, games } = read.value;
  const { ready, refused } = intakeGames({
    games,
    side: request.data.side,
    names,
  });
  const added = await addImportedGames(getDb(), account.id, ready, now);
  // The new games' mistakes are applied now (R-315), not on the next Today.
  await syncGameTraining(getDb(), account.id, now);
  const summary = await addGamesSummary(account, {
    added,
    skipped,
    refused,
    ready,
  });
  return { ok: true, summary };
}

/** What the db stored when nothing was offered to it. */
export const NOTHING_ADDED: AddedGames = {
  added: 0,
  duplicates: 0,
  notStored: [],
};

/** What went into an add-games summary: the db's answer and the games lost before it. */
interface SummaryParts {
  readonly added: AddedGames;
  /** The games `readGames` skipped; none for an import. */
  readonly skipped: readonly GameSkipped[];
  readonly refused: readonly GameNotStored[];
  /** The games offered to the db. */
  readonly ready: readonly GameToStore[];
}

/**
 * The summary of an add: the counts, every game not stored with its reason
 * and the room left, read after the add. Shared by an upload and a Lichess
 * import.
 */
export async function addGamesSummary(
  account: Account,
  parts: SummaryParts,
): Promise<AddGamesSummary> {
  const { added, skipped, refused, ready } = parts;
  const stored = await countImportedGames(getDb(), account.id);
  return {
    added: added.added,
    duplicates: added.duplicates,
    notStored: notStoredGames({
      skipped,
      refused,
      ready,
      leftOut: added.notStored,
    }),
    slotsLeft: roomLeft(stored),
  };
}

/** A stored game with how it went for the player. */
type GameWithOutcome = StoredGame & { readonly outcome: PlayerOutcome };

/** A stored game in the list, with how it went for the player and its speed (R-312). */
export type GameRow = GameWithOutcome & { readonly speed: GameSpeed };

/**
 * A stored game with its positions, for the board, and the id its source
 * gave it (a Lichess game's id; null for an upload).
 */
export type GameView = GameWithOutcome & {
  readonly pgn: string;
  readonly sourceGameId: string | null;
  readonly positions: GamePosition[];
};

export interface GamesQuery {
  readonly side: Side | null;
  readonly outcome: PlayerOutcome | null;
  /** A part of the opponent's name, the ECO code or the opening name (#484). */
  readonly q: string | null;
  /** An opening family, as `openingFamily` reads it (#484). */
  readonly opening: string | null;
  /** Online or over the board (#486). */
  readonly played: GamePlayed | null;
  /** A speed of R-312 (R-313). */
  readonly speed: GameSpeed | null;
  /** How many pages are shown; "Show more" asks for the next one. */
  readonly page: number;
}

const withOutcome = <G extends StoredGame>(
  game: G,
): G & { readonly outcome: PlayerOutcome } => ({
  ...game,
  outcome: outcomeFor(game.result, game.side),
});

/** A listed game: its outcome, and its speed from its time control and where it was played. */
const rowOf = (game: StoredGame): GameRow => ({
  ...withOutcome(game),
  speed: gameSpeed(game.timeControl, game.played),
});

/** The account's games for the filters, the pages shown so far. */
export async function myGames(
  account: Account,
  query: GamesQuery,
): Promise<{ games: GameRow[]; total: number }> {
  const { games, total } = await listImportedGames(
    getDb(),
    account.id,
    {
      side: query.side,
      outcome: query.outcome,
      search: query.q,
      family: query.opening,
      played: query.played,
      speed: query.speed,
    },
    { offset: 0, limit: gamesShown(query.page) },
  );
  return { games: games.map(rowOf), total };
}

/**
 * The speeds the account's games have, fastest first (R-313): the Speed
 * filter's choices after All.
 */
export const myGameSpeeds = (account: Account): Promise<GameSpeed[]> =>
  playerGameSpeeds(getDb(), account.id);

/** An opening family of the player's games and how many games it has. */
export interface GameFamily {
  readonly family: string;
  readonly games: number;
}

/**
 * The opening families of the account's games, A to Z, each with its game
 * count (#484): the Opening filter's choices. The family is
 * `openingFamily`'s; a name with no family is left out.
 */
export async function gameFamilies(
  account: Account,
): Promise<readonly GameFamily[]> {
  const counts = new Map<string, number>();
  for (const { opening, games } of await openingCounts(getDb(), account.id)) {
    const family = openingFamily(opening);
    if (family !== null) counts.set(family, (counts.get(family) ?? 0) + games);
  }
  return [...counts]
    .map(([family, games]) => ({ family, games }))
    .sort((a, b) => a.family.localeCompare(b.family, 'en'));
}

/** One of the account's games with its positions; null when it is not. */
export async function myGame(
  account: Account,
  id: string,
): Promise<GameView | null> {
  const row = await getImportedGame(getDb(), account.id, id);
  if (row === undefined) return null;
  // A stored game was read when it was added, so a refusal here is only a
  // guard: the page still shows the start position.
  const line = storedMainLine(row.pgn);
  const moves = line.ok ? line.value : [];
  return { ...withOutcome(row), positions: gamePositions(moves) };
}

/**
 * Switches the side the account played in its game. The read then write is
 * fine for one player's own game: a lost race only flips twice.
 */
export async function flipGameSide(
  account: Account,
  id: string,
): Promise<boolean> {
  const row = await getImportedGame(getDb(), account.id, id);
  if (row === undefined) return false;
  return setImportedGameSide(getDb(), account.id, id, otherSide(row.side));
}

/**
 * Switches where the account's game was played (#486): online to over the
 * board or back. Read then write, as `flipGameSide`.
 */
export async function switchGamePlayed(
  account: Account,
  id: string,
): Promise<boolean> {
  const row = await getImportedGame(getDb(), account.id, id);
  if (row === undefined) return false;
  return setImportedGamePlayed(
    getDb(),
    account.id,
    id,
    otherPlayed(row.played),
  );
}

export const removeGame = (account: Account, id: string): Promise<boolean> =>
  deleteImportedGame(getDb(), account.id, id);
