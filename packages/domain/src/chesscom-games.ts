/**
 * The Chess.com games import (#436, R-314): which fetched games the import
 * wants, the player's side by the Chess.com usernames, and the address a
 * game opens at. The rest (the intake, the cursor, the window) is every
 * account import's (account-import.ts, import-period.ts). The input is
 * structural: the domain does not import the integrations package.
 */
import { gameSpeed, START_KEY, type GameSpeed } from '@mychess/chess';
import {
  decideFetchedBatch,
  sideByName,
  type AccountBatchDecision,
} from './account-import';
import type { AccountImportWindow } from './import-period';

/** A game as the Chess.com client fetched it. */
export interface ChesscomGameInput {
  readonly url: string;
  readonly pgn: string;
  /** When the game ended, in epoch milliseconds: the cursor follows it. */
  readonly endTime: number;
  readonly rated: boolean;
  readonly rules: string;
  readonly timeControl: string;
  /** The start position's FEN; null when Chess.com gave none. */
  readonly initialSetup: string | null;
  readonly white: string;
  readonly black: string;
}

/**
 * The speeds the import takes (R-314), by R-312's rule on the game's time
 * control, so they mean what they mean for Lichess games. Chess.com's own
 * `time_class` has no classical (its rapid covers long games too), so it is
 * not read; bullet and Daily (correspondence) games, and games with no
 * usable time control (unknown), are not imported.
 */
const CHESSCOM_IMPORTED_SPEEDS: readonly GameSpeed[] = [
  'blitz',
  'rapid',
  'classical',
];

/** A game's own page on Chess.com: a live game, in the new or the short form. */
const CHESSCOM_GAME = /^https:\/\/www\.chess\.com\/game(?:\/live)?\/\d{1,20}$/;

/** Whether `fen` is the standard start (none given counts as the standard start). */
function fromStandardStart(fen: string | null): boolean {
  const fields = fen?.trim().split(/\s+/) ?? [];
  if (fields.length === 0 || fields[0] === '') return true;
  return fields.slice(0, 4).join(' ') === START_KEY;
}

/**
 * Whether the import takes `game` (R-314): rated, standard chess, from the
 * standard start, of speed blitz, rapid or classical. The client asks with
 * it too, to know when it has read enough months.
 */
export function isChesscomGameWanted(game: ChesscomGameInput): boolean {
  return (
    game.rated &&
    game.rules === 'chess' &&
    fromStandardStart(game.initialSetup) &&
    CHESSCOM_IMPORTED_SPEEDS.includes(gameSpeed(game.timeControl, 'online'))
  );
}

/**
 * Decides one fetched batch (#436): the newest `max` wanted games, each
 * ready to store (side by the linked username, compared without case; the
 * source id the game's address) or not stored; the other games only
 * counted; the cursor target (the newest end time of all) and whether the
 * window was filled: the wanted games and the games that did not parse
 * reached the max.
 */
export function decideChesscomBatch(request: {
  readonly games: readonly ChesscomGameInput[];
  readonly dropped: number;
  readonly username: string;
  readonly window: Pick<AccountImportWindow, 'max'>;
}): AccountBatchDecision {
  const { games, dropped, username, window } = request;
  const fetched = games.map((game) => ({
    sourceGameId: chesscomGameAddress(game.url),
    pgn: game.pgn,
    side: sideByName(game, username),
    at: game.endTime,
    wanted: isChesscomGameWanted(game),
  }));
  const wanted = fetched.filter((game) => game.wanted).length;
  return decideFetchedBatch({
    games: fetched,
    source: 'chesscom',
    max: window.max,
    filled: wanted + dropped,
  });
}

/**
 * The address of a Chess.com game, `https://www.chess.com/game/live/{id}`
 * or `https://www.chess.com/game/{id}`, or null for any other text, which
 * no link may carry.
 */
export function chesscomGameAddress(url: string): string | null {
  return CHESSCOM_GAME.test(url) ? url : null;
}
