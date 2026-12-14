/**
 * What every account import shares (Lichess #435, Chess.com #436): a fetched
 * batch, each game already marked wanted or not and given the player's side
 * by the source's own rule, becomes games ready to store (as an upload's
 * are), games not stored with the reason, a count of the games not wanted,
 * and where the import cursor goes. The sources differ only in what they
 * fetch and how they tell a wanted game and the player's side.
 */
import { ok, readSingleGame, type Result, type Side } from '@mychess/chess';
import {
  decide,
  playersOf,
  skippedEntry,
  type GameIntake,
  type GameNotStored,
  type GameToStore,
} from './game-intake';
import type { GameSource } from './imported-game';

/** A game an account import fetched, as its source decided it. */
export interface FetchedGame {
  /** The id the source gave the game; null when it gave none usable. */
  readonly sourceGameId: string | null;
  readonly pgn: string;
  /** The player's side; null when the source's names do not tell. */
  readonly side: Side | null;
  /** The game's time the cursor follows, in epoch milliseconds. */
  readonly at: number;
  /** Whether the import takes the game (rated, standard, a speed it keeps). */
  readonly wanted: boolean;
}

/** What a fetched batch of games comes to. */
export interface AccountBatchDecision extends GameIntake {
  /** Games not asked for (not rated, a variant, a speed not imported). */
  readonly ignored: number;
  /** The wanted games taken: at most the window's max. */
  readonly taken: number;
  /**
   * Where the import cursor goes: the newest time of ALL the games fetched,
   * the ignored included, so an ignored or a later deleted game never
   * returns. Null when nothing was fetched: leave the cursor alone.
   */
  readonly cursor: Date | null;
  /** The fetch came back full, so older games may remain. */
  readonly atLimit: boolean;
}

/** One account import batch to decide. */
export interface FetchedBatch {
  /** The games fetched, newest first. */
  readonly games: readonly FetchedGame[];
  readonly source: Exclude<GameSource, 'pgn'>;
  /** The window's max: the most wanted games taken, the newest. */
  readonly max: number;
  /** What the source counts against max for `atLimit`. */
  readonly filled: number;
}

/**
 * Decides one fetched batch: the newest `max` wanted games, each ready to
 * store or not stored (ignored ones are only counted, never listed), the
 * cursor target and whether the window was filled. Whether the cursor may
 * then move depends on the room left (`cursorMayAdvance`).
 */
export function decideFetchedBatch(batch: FetchedBatch): AccountBatchDecision {
  const { games, source, max, filled } = batch;
  const wanted = games.filter((game) => game.wanted);
  const keep = wanted.slice(0, max);
  return {
    ...intakeFetched(keep, source),
    ignored: games.length - wanted.length,
    taken: keep.length,
    cursor: newest(games),
    atLimit: filled >= max,
  };
}

function newest(games: readonly FetchedGame[]): Date | null {
  if (games.length === 0) return null;
  return new Date(Math.max(...games.map((game) => game.at)));
}

/**
 * The side whose name is `username`, compared without case; null when
 * neither or both are (a side with no name never matches).
 */
export function sideByName(
  names: { readonly white: string | null; readonly black: string | null },
  username: string,
): Side | null {
  const own = username.toLowerCase();
  const white = names.white?.toLowerCase() === own;
  const black = names.black?.toLowerCase() === own;
  if (white === black) return null;
  return white ? 'white' : 'black';
}

/** One fetched game as ready to store or as not stored, by its number. */
function intakeOne(
  input: FetchedGame,
  game: number,
  source: FetchedBatch['source'],
): Result<GameToStore, GameNotStored> {
  const read = readSingleGame(input.pgn, game);
  if (!read.ok) return { ok: false, refusal: skippedEntry(read.refusal) };
  const players = playersOf(read.value);
  const taken = decide(read.value, input.side, {
    source,
    sourceGameId: input.sourceGameId,
  });
  return taken.ok
    ? ok({ game, players, ...taken.value })
    : { ok: false, refusal: { game, players, reason: taken.refusal.reason } };
}

/**
 * Decides every wanted game as an upload's games are: ready to store as
 * played from its side (none: `game.sideUnknown`), or not stored with the
 * reason. Games are numbered by their place in the list. The fingerprint is
 * an upload's, so a game uploaded as a PGN and later imported is the same
 * game, stored once.
 */
function intakeFetched(
  games: readonly FetchedGame[],
  source: FetchedBatch['source'],
): GameIntake {
  const ready: GameToStore[] = [];
  const refused: GameNotStored[] = [];
  games.forEach((input, i) => {
    const decided = intakeOne(input, i + 1, source);
    if (decided.ok) ready.push(decided.value);
    else refused.push(decided.refusal);
  });
  return { ready, refused };
}
