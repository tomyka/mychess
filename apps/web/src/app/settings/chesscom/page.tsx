import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { chesscomLinkView } from '../../../server/chesscom-link';
import { requireOnboarded } from '../../../server/session';
import { ChesscomLink } from '../chesscom-link';
import { SettingsScreen } from '../screen';

/**
 * Settings' Chess.com screen (#436, R-314): link the player's Chess.com
 * account by a code in its public profile, or unlink it.
 */
export default async function ChesscomPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readSettingsQuery(await searchParams);
  const view = await chesscomLinkView(account, new Date());
  return (
    <SettingsScreen name="chesscom" from={tabIdOf(query.from)}>
      <ChesscomLink view={view} />
    </SettingsScreen>
  );
}
