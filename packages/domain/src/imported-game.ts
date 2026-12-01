/**
 * An Imported game (docs/CONTEXT.md, #434): a real game of a player, stored
 * as its own PGN with the fields the list filters on. One kind whatever the
 * source (an uploaded or pasted PGN now, a Lichess or Chess.com account
 * later). The player's side is kept with it.
 */
import {
  classify,
  ok,
  refuse,
  sideFromNames,
  SIDES,
  type ReadGame,
  type Result,
  type Side,
} from '@mychess/chess';
import { z } from 'zod';
import type { Account } from './account';
import {
  calendarDate,
  GAME_RESULTS,
  isCalendarDay,
  singleLineText,
  type GameResult,
} from './game-fields';

export const GAME_SOURCES = ['pgn', 'lichess', 'chesscom'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

/** Most games a player keeps (owner delegated to the lead, 2026-12-01). */
export const GAMES_PER_PLAYER_MAX = 5_000;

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
});

type ImportedGameInput = z.input<typeof importedGameSchema>;
export type ImportedGameValue = z.infer<typeof importedGameSchema>;

/** The side an upload names: a side, or `auto` to match the player's names. */
export type SideChoice = Side | 'auto';

/** Why a game is not stored; each is a message-catalogue key. */
export type GameRefusal =
  | { readonly reason: 'game.sideUnknown' }
  | { readonly reason: 'game.invalid' }
  | { readonly reason: 'game.tooLong' };

/**
 * The player's side in a game: the choice when it is a side, else the side
 * the player's `names` take in the White and Black tags; refused when they
 * name neither or both.
 */
export function resolveSide(
  headers: Readonly<Record<string, string>>,
  choice: SideChoice,
  names: readonly string[],
): Result<Side, { readonly reason: 'game.sideUnknown' }> {
  if (choice !== 'auto') return ok(choice);
  const found = sideFromNames(headers, names);
  return found === null ? refuse('game.sideUnknown') : ok(found);
}

/** How many more games a player with `stored` games may keep. */
export const roomLeft = (stored: number): number =>
  Math.max(0, GAMES_PER_PLAYER_MAX - stored);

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

/** The names the player goes by in a game: the display name and Lichess's. */
export const ownGameNames = (
  account: Pick<Account, 'displayName'>,
  lichess: string | null,
): string[] => [account.displayName, ...(lichess === null ? [] : [lichess])];

const resultOf = (tag: string | undefined): GameResult =>
  GAME_RESULTS.find((r) => r === tag?.trim()) ?? '*';

const present = (tag: string | undefined): string | null => {
  const value = tag?.trim();
  return value === undefined || value === '' || value === '?' ? null : value;
};

/** The opening: the game's own tags, else the table's name for its moves. */
function openingOf(
  headers: Readonly<Record<string, string>>,
  moves: readonly string[],
): { eco: string | null; opening: string | null } {
  const { ECO, Opening } = headers;
  const eco = present(ECO);
  const opening = present(Opening);
  if (eco !== null || opening !== null) return { eco, opening };
  const named = classify(moves);
  return { eco: named?.code ?? null, opening: named?.name ?? null };
}

/**
 * The stored game for a game read from a PGN, as played from `side`; refused
 * when a field fails the schema (`game.invalid`) or the PGN is over the cap
 * (`game.tooLong`).
 */
export function importedGameFromRead(
  game: ReadGame,
  side: Side,
  source: GameSource,
): Result<ImportedGameValue, GameRefusal> {
  const { White, Black, Result: result, Date: date, Event } = game.headers;
  const candidate: ImportedGameInput = {
    source,
    sourceGameId: null,
    pgn: game.pgn,
    white: present(White) ?? '?',
    black: present(Black) ?? '?',
    result: resultOf(result),
    playedOn: dayOf(date),
    event: present(Event) ?? '?',
    ...openingOf(game.headers, game.moves),
    side,
  };
  const parsed = importedGameSchema.safeParse(candidate);
  if (parsed.success) return ok(parsed.data);
  const tooLong = parsed.error.issues.some((i) => i.message === 'game.tooLong');
  return tooLong ? refuse('game.tooLong') : refuse('game.invalid');
}
