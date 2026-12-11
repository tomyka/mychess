import { trainingSettings } from '@mychess/db';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import {
  readSettingsQuery,
  tabIdOf,
  type SearchParams,
} from '../../lib/routes';
import { getDb } from '../../server/db';
import { requireOnboarded } from '../../server/session';
import { settingsOverview } from '../../server/settings-overview';
import { settingsBack } from '../shell/nav-tabs';
import { PageHeader } from '../shell/page-header';
import { OldSettingsHash } from './old-hash';
import { SettingsList } from './settings-list';
import { SECTION_TITLE, SETTINGS_CARD } from './styles';
import { TrainingForm } from './training-form';

/**
 * "Settings", back to the tab the account menu opened it from (`?from=`),
 * among the account's own tabs (settingsBack), by the tab's own name.
 */
function Header({
  from,
  isCoach,
}: {
  readonly from: string | undefined;
  readonly isCoach: boolean;
}): JSX.Element {
  const t = useTranslations('settings');
  // A tab's name is its id in nav, as the tab bar writes it.
  const tabName = useTranslations('nav');
  const tab = settingsBack(from, { isCoach });
  return (
    <PageHeader
      back={{ href: tab.href, parent: tabName(tab.id) }}
      title={t('title')}
    />
  );
}

/** Training beside the list from lg (#485), under its own heading. */
function TrainingBeside({
  children,
}: {
  readonly children: JSX.Element;
}): JSX.Element {
  const t = useTranslations('settings.list');
  return (
    <section
      aria-labelledby="settings-training"
      className={`${SETTINGS_CARD} hidden lg:flex`}
    >
      <h2 id="settings-training" className={SECTION_TITLE}>
        {t('training')}
      </h2>
      {children}
    </section>
  );
}

// Settings' list (#485): the whole page on a phone; from lg the layout
// shows the list beside this page, which then shows Training. A failed
// provider link comes back to Sign-in methods, not here.
export default async function SettingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<JSX.Element> {
  const account = await requireOnboarded();
  const query = readSettingsQuery(await searchParams);
  const overview = await settingsOverview();
  const training = await trainingSettings(getDb(), account.id);
  return (
    <main className="flex flex-col gap-6">
      <OldSettingsHash />
      <Header from={query.from} isCoach={overview.isCoach} />
      <div className="lg:hidden">
        <SettingsList overview={overview} />
      </div>
      <TrainingBeside>
        <TrainingForm
          settings={training.settings}
          repertoires={training.repertoires}
          from={tabIdOf(query.from)}
        />
      </TrainingBeside>
    </main>
  );
}
