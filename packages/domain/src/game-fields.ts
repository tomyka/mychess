// What every kind of stored game checks the same way (Broadcast games and
// Imported games): the four PGN results, a result seen from a side, a
// single-line text and a calendar date. Issue messages are message-catalogue
// keys the caller names.
import type { Side } from '@mychess/chess';
import { z } from 'zod';

/** The PGN game results. */
export const GAME_RESULTS = ['1-0', '0-1', '1/2-1/2', '*'] as const;

export type GameResult = (typeof GAME_RESULTS)[number];

/** A game's result from one player's side; `unknown` for an unfinished `*`. */
export type PlayerOutcome = 'win' | 'draw' | 'loss' | 'unknown';

/** The outcomes a list of games filters by: every one but `unknown`. */
export const FILTER_OUTCOMES = [
  'win',
  'draw',
  'loss',
] as const satisfies readonly PlayerOutcome[];

export type FilterOutcome = (typeof FILTER_OUTCOMES)[number];

const WHITE_OUTCOME: Readonly<Record<GameResult, PlayerOutcome>> = {
  '1-0': 'win',
  '0-1': 'loss',
  '1/2-1/2': 'draw',
  '*': 'unknown',
};

const BLACK_OUTCOME: Readonly<Record<GameResult, PlayerOutcome>> = {
  '1-0': 'loss',
  '0-1': 'win',
  '1/2-1/2': 'draw',
  '*': 'unknown',
};

/** `result` as the player on `side` sees it. */
export const outcomeFor = (result: GameResult, side: Side): PlayerOutcome =>
  side === 'white' ? WHITE_OUTCOME[result] : BLACK_OUTCOME[result];

/**
 * A C0 or C1 control character (a line break included) or a format
 * character: bidi controls and zero-width characters, which can make a name
 * show reversed or spoofed (#346). The integrations strip the same set.
 */
const CONTROL_CHARACTER = /[\p{Cc}\p{Cf}]/u;

/** A trimmed, single-line text of 1 to `max` characters, refused with `issue`. */
export const singleLineText = (max: number, issue: string): z.ZodType<string> =>
  z
    .string()
    .trim()
    .min(1, issue)
    .max(max, issue)
    .refine((text) => !CONTROL_CHARACTER.test(text), issue);

/** Whether `text` (`YYYY-MM-DD`) names a day of the calendar. */
export function isCalendarDay(text: string): boolean {
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}

/** A `YYYY-MM-DD` day of the calendar, refused with `issue`. */
export const calendarDate = (issue: string): z.ZodType<string> =>
  z
    .string()
    .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, issue)
    .refine(isCalendarDay, issue);
