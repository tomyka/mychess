import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { requireOnboarded } from '../../../server/session';
import { ProfileForm } from '../profile-form';
import { SettingsScreen } from '../screen';

/** Settings' Profile screen (#485): the display name. */
export default async function ProfilePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  return (
    <SettingsScreen name="profile" from={from}>
      <ProfileForm displayName={account.displayName} />
    </SettingsScreen>
  );
}
