import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { PageHeader } from '../../shell/page-header';
import { GamesSwitch } from '../games-switch';

/**
 * Opponents' title row, shared by the page and its loading state: the
 * title is the Games tab's Opponents part (#434), under the switch between
 * My games and Opponents, over what the page does.
 */
export function FideHeader(): JSX.Element {
  const t = useTranslations();
  return (
    <PageHeader title={t('games.opponents.title')}>
      <GamesSwitch current="opponents" />
      <p className="text-fg-muted">{t('fide.intro')}</p>
    </PageHeader>
  );
}
