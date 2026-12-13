/**
 * An Imported game (docs/CONTEXT.md, #434): a real game of a player, stored
 * as its own PGN with the fields the list filters on. One kind whatever the
 * source (an uploaded or pasted PGN now, a Lichess or Chess.com account
 * later). The player's side is kept with it. How a PGN's games become stored
 * games is the intake (`game-intake.ts`).
 */
import { SIDES, TIME_CONTROL } from '@mychess/chess';
import { z } from 'zod';
import type { Account } from './account';
import { calendarDate, GAME_RESULTS, singleLineText } from './game-fields';

export const GAME_SOURCES = ['pgn', 'lichess', 'chesscom'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

/** Where a game was played: online or over the board (#486, `playedOf`). */
export const GAME_PLAYS = ['online', 'otb'] as const;
export type GamePlayed = (typeof GAME_PLAYS)[number];

/** Most games a player keeps (owner delegated to the lead, 2026-12-01). */
export const GAMES_PER_PLAYER_MAX = 5_000;

/** The games My games shows a page; "Show more" adds the next page (#434). */
export const GAMES_PAGE_SIZE = 25;

/** The most pages My games shows: every game a player keeps. */
export const GAMES_PAGES_MAX = GAMES_PER_PLAYER_MAX / GAMES_PAGE_SIZE;

/** How many games `pages` pages of My games show. */
export const gamesShown = (pages: number): number => GAMES_PAGE_SIZE * pages;

/** The largest PGN one stored game may have, in bytes. */
export const GAME_PGN_MAX_BYTES = 64 * 1024;

/** The most characters a name, event, ECO or opening keeps. */
export const GAME_TEXT_MAX = 200;

export const GAME_ISSUE = 'game.invalid';

const text = singleLineText(GAME_TEXT_MAX, GAME_ISSUE);

/** A game as stored, without its owner, id or time. */
export const importedGameSchema = z.object({
  source: z.enum(GAME_SOURCES),
  sourceGameId: z.string().min(1).max(64).nullable(),
  pgn: z
    .string()
    .min(1, GAME_ISSUE)
    .refine(
      (pgn) => new TextEncoder().encode(pgn).length <= GAME_PGN_MAX_BYTES,
      'game.tooLong',
    ),
  white: text,
  black: text,
  result: z.enum(GAME_RESULTS, GAME_ISSUE),
  playedOn: calendarDate(GAME_ISSUE).nullable(),
  event: text,
  eco: text.nullable(),
  opening: text.nullable(),
  side: z.enum(SIDES),
  played: z.enum(GAME_PLAYS),
  /** The PGN TimeControl tag as `timeControlOf` reads it, for the speed (R-312). */
  timeControl: z.string().regex(TIME_CONTROL, GAME_ISSUE).nullable(),
});

export type ImportedGameValue = z.infer<typeof importedGameSchema>;

/** How many more games a player with `stored` games may keep. */
export const roomLeft = (stored: number): number =>
  Math.max(0, GAMES_PER_PLAYER_MAX - stored);

/**
 * Whether an import's cursor may move past a fetch: only when no game ready
 * to store was left out for lack of room (`leftOut`, their numbers), so the
 * left-out games are fetched again on a later press, after the player made
 * room.
 */
export const cursorMayAdvance = (leftOut: readonly number[]): boolean =>
  leftOut.length === 0;

/** The names the player goes by in a game: the display name and Lichess's. */
export const ownGameNames = (
  account: Pick<Account, 'displayName'>,
  lichess: string | null,
): string[] => [account.displayName, ...(lichess === null ? [] : [lichess])];
