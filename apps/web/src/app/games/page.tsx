import type { JSX } from 'react';
import { readGamesQuery, type SearchParams } from '../../lib/routes';
import { myGames } from '../../server/imported-games';
import { lichessUsername } from '../../server/provider-links';
import { requireOnboarded } from '../../server/session';
import { CONTENT } from '../surfaces';
import { GamesFilters } from './games-filters';
import { GamesHeader } from './games-header';
import { GamesList } from './games-list';
import { ImportLichess } from './import-lichess';

/**
 * My games (#434): the player's own stored games, newest first, under the
 * side and result filters in the URL, 25 a page with "Show more".
 */
export default async function MyGamesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readGamesQuery(await searchParams);
  const { games, total } = await myGames(account, query);
  const linked = (await lichessUsername()) !== null;
  // With no game at all, the empty state carries its own Add games.
  const none = total === 0 && query.side === null && query.outcome === null;
  return (
    <main className={`${CONTENT} gap-6`}>
      <GamesHeader withAdd={!none} />
      <ImportLichess linked={linked} />
      <GamesFilters query={query} />
      <GamesList games={games} total={total} query={query} />
    </main>
  );
}
