import { FOUND_GAMES_LIMIT } from '@mychess/domain';
import type { JSX } from 'react';
import { readPlayersQuery, type SearchParams } from '../../lib/routes';
import { requireOnboarded } from '../../server/session';
import { CONTENT } from '../surfaces';
import { PlayersHeader } from './players-header';
import { FideSearch } from './fide-search';

/**
 * The Players tab, the FIDE ID search (#316, R-309): any signed-in account (R-186) lists a
 * player's Lichess broadcast games of the last 12 months, to prepare for
 * them (R-171, R-326). Opened from a prep check's Done (`?from=prep`), it
 * restores the search kept in the tab. Next serves it with
 * `Referrer-Policy: no-referrer` (next.config.ts).
 */
export default async function PlayersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  await requireOnboarded();
  const { restore } = readPlayersQuery(await searchParams);
  return (
    <main className={`${CONTENT} gap-6`}>
      <PlayersHeader />
      <FideSearch truncatedLimit={FOUND_GAMES_LIMIT} restore={restore} />
    </main>
  );
}
