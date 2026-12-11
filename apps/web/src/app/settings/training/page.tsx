import { trainingSettings } from '@mychess/db';
import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../../lib/routes';
import { getDb } from '../../../server/db';
import { requireOnboarded } from '../../../server/session';
import { SettingsScreen } from '../screen';
import { TrainingForm } from '../training-form';

/** Settings' Training screen (#485): the pace, the fold, Per repertoire. */
export default async function TrainingSettingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const from = tabIdOf(readSettingsQuery(await searchParams).from);
  const training = await trainingSettings(getDb(), account.id);
  return (
    <SettingsScreen name="training" from={from}>
      <TrainingForm
        settings={training.settings}
        repertoires={training.repertoires}
        from={from}
      />
    </SettingsScreen>
  );
}
