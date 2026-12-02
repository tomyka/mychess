/**
 * What makes two stored copies of one game the same game (#434): the
 * players (folded), the date as written and the main line. Comments, clocks,
 * the event and every other tag are not part of it, so the same game from
 * another export is a duplicate. The database hashes it.
 */
import { foldPlayerName } from './player-name';
import type { PgnHeaders } from './split-games';

const fold = (name: string | undefined): string => foldPlayerName(name ?? '');

export function gameFingerprint(game: {
  readonly headers: PgnHeaders;
  readonly moves: readonly string[];
}): string {
  const { White, Black, Date } = game.headers;
  return [
    fold(White),
    fold(Black),
    (Date ?? '').trim(),
    game.moves.join(' '),
  ].join('|');
}
