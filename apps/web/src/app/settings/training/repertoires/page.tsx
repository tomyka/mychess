import { trainingSettings } from '@mychess/db';
import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../../lib/routes';
import { getDb } from '../../../../server/db';
import { requireOnboarded } from '../../../../server/session';
import { RepertoireLimitsForm } from '../../repertoire-limits-form';
import { SettingsScreen } from '../../screen';

/** Settings' Per repertoire screen (R-238, R-269, #485), under Training. */
export default async function RepertoireLimitsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  const training = await trainingSettings(getDb(), account.id);
  return (
    <SettingsScreen name="repertoireLimits" from={from}>
      <RepertoireLimitsForm
        repertoires={training.repertoires}
        fallback={training.settings.variationsPerDay}
      />
    </SettingsScreen>
  );
}
