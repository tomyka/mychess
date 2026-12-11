import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { googleConfigured, readWebEnv } from '../../../server/env';
import { linkedProviders } from '../../../server/provider-links';
import { requireOnboarded } from '../../../server/session';
import { Providers } from '../providers';
import { SettingsScreen } from '../screen';

/**
 * Settings' Sign-in methods screen (#485): Google and Lichess, each linked
 * or not. A provider link comes back here, a failed one with `?error=`.
 */
export default async function SignInMethodsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readSettingsQuery(await searchParams);
  const links = await linkedProviders();
  return (
    <SettingsScreen name="signIn" from={tabIdOf(query.from)}>
      <Providers
        links={links}
        googleEnabled={googleConfigured(readWebEnv())}
        email={account.email}
        error={query.error}
      />
    </SettingsScreen>
  );
}
