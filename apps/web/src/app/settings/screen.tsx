import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import {
  ROUTES,
  SETTINGS_SCREENS,
  settingsPagePath,
  type TabId,
} from '../../lib/routes';
import { PageHeader } from '../shell/page-header';
import { SETTINGS_CARD } from './styles';

/** A Settings screen by its name in the list's messages. */
export type ScreenName = keyof typeof SETTINGS_SCREENS;

/**
 * One Settings screen (#485): its title, the way back, and its card. Back
 * leads to the list, keeping the tab Settings was opened from; from Per
 * repertoire it leads to Training.
 */
export function SettingsScreen({
  name,
  from,
  children,
}: {
  readonly name: ScreenName;
  readonly from: TabId | null;
  readonly children: ReactNode;
}): JSX.Element {
  const t = useTranslations('settings');
  const back =
    name === 'repertoireLimits'
      ? {
          href: settingsPagePath(SETTINGS_SCREENS.training, from),
          parent: t('list.training'),
        }
      : { href: settingsPagePath(ROUTES.settings, from), parent: t('title') };
  return (
    <main className="flex flex-col gap-6">
      <PageHeader back={back} title={t(`list.${name}`)} />
      <div className={SETTINGS_CARD}>{children}</div>
    </main>
  );
}
