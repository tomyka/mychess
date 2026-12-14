/**
 * The Lichess games import (#435): which fetched games the import wants and
 * the player's side by the Lichess ids; the rest (the intake, the cursor,
 * the window) is every account import's (account-import.ts,
 * import-period.ts). The input is structural: the domain does not import
 * the integrations package.
 */
import {
  decideFetchedBatch,
  sideByName,
  type AccountBatchDecision,
} from './account-import';
import { LICHESS_GAME_URL } from './broadcast-game';
import type { AccountImportWindow } from './import-period';

/** A game as the Lichess client fetched it. */
export interface LichessGameInput {
  readonly id: string;
  readonly pgn: string;
  /** Epoch milliseconds. */
  readonly createdAt: number;
  readonly whiteId: string | null;
  readonly blackId: string | null;
  readonly variant: string;
  readonly perf: string;
  readonly rated: boolean;
}

/**
 * The perfs the import takes (owner, 2026-12-01): blitz, rapid and classical.
 * Bullet, ultraBullet and correspondence are not imported, as a game's start
 * time is the cursor and a long game could end after a later press. The one
 * owner of this rule: the client asks Lichess for these perfs (its `perfType`
 * query) and the decision keeps only these, a perf not named is ignored.
 */
export const LICHESS_IMPORTED_PERFS: readonly string[] = [
  'blitz',
  'rapid',
  'classical',
];

const LICHESS_GAME = new RegExp(LICHESS_GAME_URL);

const isWanted = (game: LichessGameInput): boolean =>
  game.rated &&
  game.variant === 'standard' &&
  LICHESS_IMPORTED_PERFS.includes(game.perf);

/**
 * Decides one fetched batch (#435): which games the import wants (ignored
 * ones are only counted, never listed as not stored), each wanted game as
 * ready to store or not stored, the cursor target (the newest creation
 * time) and whether the window was filled: the lines Lichess sent (games
 * parsed and lines dropped) reached the window's max. `dropped` is the
 * count of lines the client could not parse.
 */
export function decideLichessBatch(request: {
  readonly games: readonly LichessGameInput[];
  readonly dropped: number;
  readonly username: string;
  readonly window: Pick<AccountImportWindow, 'max'>;
}): AccountBatchDecision {
  const { games, dropped, username, window } = request;
  return decideFetchedBatch({
    games: games.map((game) => ({
      sourceGameId: game.id,
      pgn: game.pgn,
      side: sideByName({ white: game.whiteId, black: game.blackId }, username),
      at: game.createdAt,
      wanted: isWanted(game),
    })),
    source: 'lichess',
    max: window.max,
    filled: games.length + dropped,
  });
}

/**
 * The address of a Lichess game by its id, or null when the id would make no
 * address safe as a link target (LICHESS_GAME_URL).
 */
export function lichessGameAddress(id: string): string | null {
  const address = `https://lichess.org/${id}`;
  return LICHESS_GAME.test(address) ? address : null;
}
