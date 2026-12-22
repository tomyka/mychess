/**
 * Which of a PGN file's games a repertoire import selects by default
 * (R-324): every game but tests and played games, which the Player may
 * still select.
 */
import { usable } from './game-names';
import type { PgnHeaders } from './split-games';

/**
 * What a game of the file is: a line to learn, a test (named as one) or a
 * game played between two named players to a finished result.
 */
export type GameKind = 'line' | 'test' | 'played';

/** "test", "quiz" or "exercise" as a whole word, in any letter case. */
const TEST_WORD = /\b(?:test|quiz|exercise)\b/iu;

/** The results of a finished game. */
const FINISHED = new Set(['1-0', '0-1', '1/2-1/2']);

/** Both players named, and a finished result. */
const isPlayed = (headers: PgnHeaders): boolean =>
  usable(headers['White']) !== null &&
  usable(headers['Black']) !== null &&
  FINISHED.has(headers['Result']?.trim() ?? '');

/**
 * The kind of a game with `headers`, named `name` by the import (R-63; null
 * for none): a test when its name holds the word "test", "quiz" or
 * "exercise", else a played game, else a line. A test is a test whoever
 * played it.
 */
export function gameKind(headers: PgnHeaders, name: string | null): GameKind {
  if (name !== null && TEST_WORD.test(name)) return 'test';
  return isPlayed(headers) ? 'played' : 'line';
}

/** Whether a game of `kind` is selected by default: only lines are. */
export const selectedByDefault = (kind: GameKind): boolean => kind === 'line';
