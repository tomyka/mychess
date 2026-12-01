import 'server-only';
// My games' use cases (#434): adding games from a PGN text, listing, showing,
// flipping the side of and removing a player's own games. Every function is
// scoped to the account, and the db queries filter by owner again. The rules
// (which side, what a game may hold, the room left) live in the domain; this
// file reads the text, asks the domain game by game, stores, and reports.
import {
  gameFingerprint,
  gamePositions,
  PGN_LIMITS,
  otherSide,
  readGames,
  storedMainLine,
  type GamePosition,
  type GameSkipped,
  type ImportRefusal,
  type ReadGame,
  type ReadGames,
  type Side,
} from '@mychess/chess';
import {
  addImportedGames,
  countImportedGames,
  countRateLimited,
  deleteImportedGame,
  getImportedGame,
  listImportedGames,
  setImportedGameSide,
  type GameToStore,
  type StoredGame,
} from '@mychess/db';
import {
  GAMES_ADD_RATE_LIMIT,
  gamesAddRateKey,
  GAMES_PER_PLAYER_MAX,
  importedGameFromRead,
  outcomeFor,
  resolveSide,
  roomLeft,
  type Account,
  type GameRefusal,
  type PlayerOutcome,
  type SideChoice,
} from '@mychess/domain';
import { z } from 'zod';
import { getDb } from './db';
import { refusalOf } from './parse-refusal';

const PGN_UNREADABLE = 'pgn.unreadable';
const PGN_TOO_LARGE = 'pgn.tooLarge';

/** Why one game of an upload was not stored: a message-catalogue key. */
type GameNotStoredReason =
  GameSkipped['reason'] | GameRefusal['reason'] | 'games.limitReached';

/** A game the upload did not store: its number, its label and why. */
export interface GameNotStored {
  readonly game: number;
  readonly label: string;
  readonly reason: GameNotStoredReason;
  /** The limit broken, when the reason is a limit. */
  readonly limit?: number;
}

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

/** "White vs Black" from the game's tags, `?` for a missing one. */
function labelOf(game: ReadGame): string {
  const { White, Black } = game.headers;
  return `${White ?? '?'} vs ${Black ?? '?'}`;
}

/** A game ready to store, with the number and label the summary names it by. */
interface Ready {
  readonly game: number;
  readonly label: string;
  readonly store: GameToStore;
}

interface Prepared {
  readonly ready: readonly Ready[];
  readonly refused: readonly GameNotStored[];
}

type Preparation =
  | { readonly ok: true; readonly ready: Ready }
  | { readonly ok: false; readonly refused: GameNotStored };

/** One read game for `choice`: ready to store, or the domain's refusal. */
function prepareOne(
  game: ReadGame,
  choice: SideChoice,
  names: readonly string[],
): Preparation {
  const label = labelOf(game);
  const side = resolveSide(game.headers, choice, names);
  const value = side.ok ? importedGameFromRead(game, side.value, 'pgn') : side;
  if (!value.ok) {
    const { reason } = value.refusal;
    return { ok: false, refused: { game: game.game, label, reason } };
  }
  const store = { value: value.value, fingerprint: gameFingerprint(game) };
  return { ok: true, ready: { game: game.game, label, store } };
}

function prepare(
  games: readonly ReadGame[],
  choice: SideChoice,
  names: readonly string[],
): Prepared {
  const prepared = games.map((game) => prepareOne(game, choice, names));
  return {
    ready: prepared.flatMap((p) => (p.ok ? [p.ready] : [])),
    refused: prepared.flatMap((p) => (p.ok ? [] : [p.refused])),
  };
}

/** The ready games the cap left out, named by their indexes among `ready`. */
const overTheCap = (
  ready: readonly Ready[],
  indexes: readonly number[],
): GameNotStored[] =>
  indexes.flatMap((index) => {
    const entry = ready[index];
    if (entry === undefined) return [];
    const { game, label } = entry;
    return [
      {
        game,
        label,
        reason: 'games.limitReached',
        limit: GAMES_PER_PLAYER_MAX,
      },
    ];
  });

const byGame = (a: GameNotStored, b: GameNotStored): number => a.game - b.game;

/** A game `readGames` left out, named by its number: its tags are not read. */
const skippedEntry = (skip: GameSkipped): GameNotStored => ({
  game: skip.game,
  label: `#${String(skip.game)}`,
  reason: skip.reason,
});

/** Stores the ready games and tells what happened to every game of the text. */
async function storeAndSummarize(
  account: Account,
  read: ReadGames,
  prepared: Prepared,
  now: Date,
): Promise<AddGamesSummary> {
  const { ready, refused } = prepared;
  const added = await addImportedGames(
    getDb(),
    account.id,
    ready.map((r) => r.store),
    now,
  );
  const stored = await countImportedGames(getDb(), account.id);
  return {
    added: added.added,
    duplicates: added.duplicates,
    notStored: [
      ...read.skipped.map(skippedEntry),
      ...refused,
      ...overTheCap(ready, added.notStored),
    ].sort(byGame),
    slotsLeft: roomLeft(stored),
  };
}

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
  const prepared = prepare(read.value.games, request.data.side, names);
  const summary = await storeAndSummarize(account, read.value, prepared, now);
  return { ok: true, summary };
}

/** A stored game in the list, with how it went for the player. */
export type GameRow = StoredGame & { readonly outcome: PlayerOutcome };

/** A stored game with its positions, for the board. */
export type GameView = GameRow & {
  readonly pgn: string;
  readonly positions: GamePosition[];
};

export interface GamesQuery {
  readonly side: Side | null;
  readonly outcome: PlayerOutcome | null;
  /** How many pages are shown; "Show more" asks for the next one. */
  readonly page: number;
}

export const GAMES_PAGE_SIZE = 25;

const withOutcome = <G extends StoredGame>(
  game: G,
): G & { readonly outcome: PlayerOutcome } => ({
  ...game,
  outcome: outcomeFor(game.result, game.side),
});

/** The account's games for the filters, the pages shown so far. */
export async function myGames(
  account: Account,
  query: GamesQuery,
): Promise<{ games: GameRow[]; total: number }> {
  const { games, total } = await listImportedGames(
    getDb(),
    account.id,
    { side: query.side, outcome: query.outcome },
    { offset: 0, limit: GAMES_PAGE_SIZE * query.page },
  );
  return { games: games.map(withOutcome), total };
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

export const removeGame = (account: Account, id: string): Promise<boolean> =>
  deleteImportedGame(getDb(), account.id, id);
