/**
 * What a lenient PGN read leaves out, shared by the repertoire import and the
 * reading of games (My games): a whole game with its reason, a second player
 * answer, or a whole text refused.
 */
import type { LimitRefusal } from './limits';
import type { ReplayRefusal } from './replay';
import type { UnreadablePgn } from './tokenize';

/** Why a game of the file was left out; each reason is a message-catalogue key. */
export type SkipReason =
  | UnreadablePgn['reason']
  | ReplayRefusal['reason']
  | 'pgn.invalidFen'
  | 'pgn.noMoves'
  | 'pgn.secondAnswer';

/**
 * What an import left out, by the game's 1-based position among the file's
 * games: a whole game, with the move at fault when there is one, or a
 * second player answer (with its full-move number) and everything below it.
 */
export type Skipped =
  | {
      readonly game: number;
      readonly reason: 'pgn.secondAnswer';
      readonly san: string;
      readonly move: number;
    }
  | {
      readonly game: number;
      readonly reason: Exclude<SkipReason, 'pgn.secondAnswer'>;
      readonly san?: string;
    };

/**
 * A second player answer left out (R-54): `san` at full move `move` of the
 * file's game number `game`.
 */
export const secondAnswer = (
  game: number,
  san: string,
  move: number,
): Skipped => ({ game, reason: 'pgn.secondAnswer', san, move });

/** Why a whole file is refused. */
export type ImportRefusal = LimitRefusal | { reason: 'pgn.noValidGames' };
