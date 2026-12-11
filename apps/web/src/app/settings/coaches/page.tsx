import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { requireOnboarded } from '../../../server/session';
import { myCoachesData } from '../../../server/settings-page';
import { MyCoaches } from '../my-coaches';
import { SettingsScreen } from '../screen';

/** Settings' My coaches screen (R-237, #485). */
export default async function MyCoachesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  const { coaches, today } = await myCoachesData(account.id, new Date());
  return (
    <SettingsScreen name="coaches" from={from}>
      <MyCoaches coaches={coaches} today={today} />
    </SettingsScreen>
  );
}
