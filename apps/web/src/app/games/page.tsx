import type { JSX } from 'react';
import { readGamesQuery, type SearchParams } from '../../lib/routes';
import {
  gameFamilies,
  myGames,
  myGameSpeeds,
} from '../../server/imported-games';
import { lichessSyncedAt } from '../../server/lichess-games';
import { lichessUsername } from '../../server/provider-links';
import { requireOnboarded } from '../../server/session';
import { CONTENT } from '../surfaces';
import { AddGamesSheet, type LichessSource } from './add-games-sheet';
import { GamesControls } from './games-controls';
import { GamesHeader } from './games-header';
import { GamesList } from './games-list';
import { hasQuery } from './games-query-form';
import { GamesStatus } from './games-status';

/**
 * My games (#434, #484): the player's own stored games, newest first,
 * under the search and the filters in the URL, 25 a page with "Show more".
 * One Add games sheet holds every way to add games, the Lichess sync too.
 */
export default async function MyGamesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readGamesQuery(await searchParams);
  const [{ games, total }, families, speeds, username, syncedAt] =
    await Promise.all([
      myGames(account, query),
      gameFamilies(account),
      myGameSpeeds(account),
      lichessUsername(),
      lichessSyncedAt(account),
    ]);
  const lichess: LichessSource = {
    linked: username !== null,
    synced: {
      syncedAt: syncedAt?.toISOString() ?? null,
      now: new Date().toISOString(),
    },
  };
  // With no game at all, only the explanation under the title: there is
  // nothing to search. Add games stays in the title row either way, so a
  // sync that brings the first games keeps its sheet open as the list fills.
  const none = total === 0 && !hasQuery(query);
  return (
    <main className={`${CONTENT} gap-4`}>
      <GamesHeader action={<AddGamesSheet lichess={lichess} />} />
      {none ? null : (
        <>
          <GamesControls query={query} families={families} speeds={speeds} />
          <GamesStatus query={query} shown={games.length} total={total} />
        </>
      )}
      <GamesList games={games} total={total} query={query} />
    </main>
  );
}
