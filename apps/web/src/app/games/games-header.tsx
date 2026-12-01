import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { ROUTES } from '../../lib/routes';
import { COMPACT_PRIMARY } from '../buttons';
import { PageHeader } from '../shell/page-header';
import { GamesSwitch } from './games-switch';

/**
 * My games' title row, shared by the page and its loading state: the
 * title, Add games beside it when there are games to add to, the switch
 * between My games and Opponents, and what the part is for (#434).
 */
export function GamesHeader({
  withAdd,
}: {
  readonly withAdd: boolean;
}): JSX.Element {
  const t = useTranslations('games');
  return (
    <PageHeader
      title={t('title')}
      actions={
        withAdd ? (
          <Link href={ROUTES.gamesImport} className={COMPACT_PRIMARY}>
            {t('add')}
          </Link>
        ) : null
      }
    >
      <GamesSwitch current="mine" />
      <p className="text-fg-muted">{t('intro')}</p>
    </PageHeader>
  );
}
