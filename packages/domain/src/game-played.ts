/**
 * Where a game was played (#486): online, on a playing site, or over the
 * board, at a tournament or a club. Decided once, when the game is added,
 * and the player may change it on the game's page.
 *
 * The rule (owner, 2026-12-10, #486): a game from an account's sync is
 * online. A PGN game is online only when its address is one game played on
 * a site: a Lichess game (lichess.org and the game's 8-character id) or a
 * Chess.com game (chess.com/game/live/…). Every other PGN game is over the
 * board, a broadcast's too: a broadcast tournament is played over the board
 * though its PGN may carry an online address (lichess.org/broadcast/…).
 */
import type { GamePlayed, GameSource } from './imported-game';

/** A game's PGN tags, by name. */
type Headers = Readonly<Record<string, string>>;

/** A Lichess game's own page: its 8-character id, a 12-character one with the side's part, or a side. */
const LICHESS_GAME =
  /^https?:\/\/(?:www\.)?lichess\.org\/[A-Za-z0-9]{8}(?:[A-Za-z0-9]{4})?(?:\/(?:white|black))?\/?$/i;

/** A Chess.com game's own page, live or daily, in the new and the old form. */
const CHESSCOM_GAME =
  /^https?:\/\/(?:www\.)?chess\.com\/(?:game\/(?:live|daily)|(?:live|daily)\/game)\/\d+\/?$/i;

/** The tags a game's address is found in: Lichess writes Site, Chess.com Link. */
const ADDRESS_TAGS = ['Site', 'Link'] as const;

const isOnlineGameAddress = (address: string): boolean =>
  LICHESS_GAME.test(address) || CHESSCOM_GAME.test(address);

/** Where a game from `source` with these PGN tags was played. */
export function playedOf(source: GameSource, headers: Headers): GamePlayed {
  if (source !== 'pgn') return 'online';
  const online = ADDRESS_TAGS.some((tag) =>
    isOnlineGameAddress(headers[tag]?.trim() ?? ''),
  );
  return online ? 'online' : 'otb';
}

/** The other kind: what the game page's switch changes a game to. */
export const otherPlayed = (played: GamePlayed): GamePlayed =>
  played === 'online' ? 'otb' : 'online';
