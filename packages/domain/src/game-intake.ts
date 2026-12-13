/**
 * The add-games intake (#434): the games read from an uploaded PGN become
 * games ready to store, or are listed with a reason. It keeps one invariant,
 * "every game of an upload is stored, or listed with a reason": `intakeGames`
 * decides the side and validates each game, `notStoredGames` assembles the
 * list of what was left out once the db has said what the cap left out.
 */
import {
  classify,
  gameFingerprint,
  ok,
  refuse,
  sideFromNames,
  timeControlOf,
  type GameSkipped,
  type ReadGame,
  type Result,
  type Side,
} from '@mychess/chess';
import { isCalendarDay, GAME_RESULTS, type GameResult } from './game-fields';
import { playedOf } from './game-played';
import {
  GAME_ISSUE,
  GAMES_PER_PLAYER_MAX,
  importedGameSchema,
  type ImportedGameValue,
} from './imported-game';

/** The side an upload names: a side, or `auto` to match the player's names. */
export type SideChoice = Side | 'auto';

/** Why the intake refuses a game; each is a message-catalogue key. */
type GameRefusal =
  | { readonly reason: 'game.sideUnknown' }
  | { readonly reason: 'game.invalid' }
  | { readonly reason: 'game.tooLong' };

/** Why one game of an upload was not stored: a message-catalogue key. */
type GameNotStoredReason =
  GameSkipped['reason'] | GameRefusal['reason'] | 'games.limitReached';

/** The names of a game's players as its tags gave them; `?` for a missing one. */
interface GamePlayers {
  readonly white: string;
  readonly black: string;
}

/**
 * A game the upload did not store: its number, its players (null when its
 * tags were not read) and why.
 */
export interface GameNotStored {
  readonly game: number;
  readonly players: GamePlayers | null;
  readonly reason: GameNotStoredReason;
  /** The limit broken, when the reason is a limit. */
  readonly limit?: number;
}

/**
 * A game ready to store: its number and players in the upload, the validated
 * stored fields and the fingerprint of the same game, which the db makes its
 * content hash from. Only the intake builds one.
 */
export interface GameToStore {
  readonly game: number;
  readonly players: GamePlayers;
  readonly value: ImportedGameValue;
  readonly fingerprint: string;
}

export interface GameIntake {
  readonly ready: readonly GameToStore[];
  readonly refused: readonly GameNotStored[];
}

/** Which games to take, and for whom. */
export interface IntakeRequest {
  readonly games: readonly ReadGame[];
  readonly side: SideChoice;
  /** The names the player goes by, matched for `auto`. */
  readonly names: readonly string[];
}

type Headers = Readonly<Record<string, string>>;

/** The choice when it is a side, else the side the names take; null if none. */
function sideOf(
  headers: Headers,
  choice: SideChoice,
  names: readonly string[],
): Side | null {
  return choice === 'auto' ? sideFromNames(headers, names) : choice;
}

/**
 * A PGN `Date` tag (`2024.03.15`) as `YYYY-MM-DD`; null when absent, partial
 * (`2024.??.??`, `2024.00.00`) or not a day of the calendar (`2024.02.30`).
 */
function dayOf(date: string | undefined): string | null {
  const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date?.trim() ?? '');
  if (match === null) return null;
  const day = `${match[1] ?? ''}-${match[2] ?? ''}-${match[3] ?? ''}`;
  return isCalendarDay(day) ? day : null;
}

const resultOf = (tag: string | undefined): GameResult =>
  GAME_RESULTS.find((r) => r === tag?.trim()) ?? '*';

const present = (tag: string | undefined): string | null => {
  const value = tag?.trim();
  return value === undefined || value === '' || value === '?' ? null : value;
};

/** The opening: the game's own tags, else the table's name for its moves. */
function openingOf(
  headers: Headers,
  moves: readonly string[],
): { eco: string | null; opening: string | null } {
  const { ECO, Opening } = headers;
  const eco = present(ECO);
  const opening = present(Opening);
  if (eco !== null || opening !== null) return { eco, opening };
  const named = classify(moves);
  return { eco: named?.code ?? null, opening: named?.name ?? null };
}

/** Where a stored game came from: its source and the id the source gave it. */
export type GameOrigin = Pick<ImportedGameValue, 'source' | 'sourceGameId'>;

const UPLOAD: GameOrigin = { source: 'pgn', sourceGameId: null };

/**
 * The stored fields of a read game from `origin`, as played from `side`;
 * refused if invalid.
 */
function valueOf(
  game: ReadGame,
  side: Side,
  origin: GameOrigin,
): Result<ImportedGameValue, GameRefusal> {
  const { White, Black, Result: result, Date: date, Event } = game.headers;
  const parsed = importedGameSchema.safeParse({
    ...origin,
    pgn: game.pgn,
    white: present(White) ?? '?',
    black: present(Black) ?? '?',
    result: resultOf(result),
    playedOn: dayOf(date),
    event: present(Event) ?? '?',
    ...openingOf(game.headers, game.moves),
    side,
    played: playedOf(origin.source, game.headers),
    timeControl: timeControlOf(game.headers),
  });
  if (parsed.success) return ok(parsed.data);
  const tooLong = parsed.error.issues.some((i) => i.message === 'game.tooLong');
  return refuse(tooLong ? 'game.tooLong' : GAME_ISSUE);
}

/**
 * One read game as played from `side` (null: not known, `game.sideUnknown`):
 * its stored fields with its fingerprint, or the refusal. Shared by the
 * upload and the Lichess import, so both decide a game the same way.
 */
export function decide(
  game: ReadGame,
  side: Side | null,
  origin: GameOrigin,
): Result<Pick<GameToStore, 'value' | 'fingerprint'>, GameRefusal> {
  if (side === null) return refuse('game.sideUnknown');
  const value = valueOf(game, side, origin);
  if (!value.ok) return value;
  return ok({ value: value.value, fingerprint: gameFingerprint(game) });
}

/** One game of an upload: decided from the side the request names. */
const take = (
  game: ReadGame,
  request: IntakeRequest,
): Result<Pick<GameToStore, 'value' | 'fingerprint'>, GameRefusal> =>
  decide(game, sideOf(game.headers, request.side, request.names), UPLOAD);

/** The players from the game's tags, `?` for a missing one. */
export function playersOf(game: ReadGame): GamePlayers {
  const { White, Black } = game.headers;
  return { white: White ?? '?', black: Black ?? '?' };
}

/**
 * Decides every game read from a PGN: ready to store as played from the
 * chosen side (or, for `auto`, the side the player's names take), or refused
 * with `game.sideUnknown` (no name or both match), `game.invalid` (a field
 * fails the schema) or `game.tooLong` (the PGN is over the byte cap).
 */
export function intakeGames(request: IntakeRequest): GameIntake {
  const ready: GameToStore[] = [];
  const refused: GameNotStored[] = [];
  for (const game of request.games) {
    const players = playersOf(game);
    const taken = take(game, request);
    if (taken.ok) {
      ready.push({ game: game.game, players, ...taken.value });
    } else {
      refused.push({ game: game.game, players, reason: taken.refusal.reason });
    }
  }
  return { ready, refused };
}

/** A game `readGames` left out: its tags are not read, so it has no players. */
export const skippedEntry = (skip: GameSkipped): GameNotStored => ({
  game: skip.game,
  players: null,
  reason: skip.reason,
});

/** What an upload left out, from the three places a game can be lost. */
export interface NotStoredParts {
  /** The games `readGames` skipped. */
  readonly skipped: readonly GameSkipped[];
  /** The games the intake refused. */
  readonly refused: readonly GameNotStored[];
  /** The games offered to the db, to name the ones the cap left out. */
  readonly ready: readonly GameToStore[];
  /** The numbers of the games the db left out for lack of room. */
  readonly leftOut: readonly number[];
}

/** Every game of the upload that was not stored, in game order, with why. */
export function notStoredGames(parts: NotStoredParts): GameNotStored[] {
  const { skipped, refused, ready, leftOut } = parts;
  const capped = ready
    .filter((r) => leftOut.includes(r.game))
    .map(({ game, players }): GameNotStored => ({
      game,
      players,
      reason: 'games.limitReached',
      limit: GAMES_PER_PLAYER_MAX,
    }));
  return [...skipped.map(skippedEntry), ...refused, ...capped].sort(
    (a, b) => a.game - b.game,
  );
}
