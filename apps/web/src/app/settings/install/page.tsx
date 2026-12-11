import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { requireOnboarded } from '../../../server/session';
import { InstallApp } from '../install-app';
import { SettingsScreen } from '../screen';

/** Settings' Install the app screen (R-7, #438, #485). */
export default async function InstallPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  return (
    <SettingsScreen name="install" from={from}>
      <InstallApp />
    </SettingsScreen>
  );
}
