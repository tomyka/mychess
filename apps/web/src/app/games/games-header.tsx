import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import { PageHeader } from '../shell/page-header';
import { GamesSwitch } from './games-switch';

/**
 * The Games title row, shared by My games, Opponents and their loading
 * states (#434, #484): the title "Games" with the part's action beside it
 * (My games' Add), then the tabs between My games and Opponents, then the
 * part's own intro when it has one.
 */
export function GamesHeader({
  current,
  action,
  children,
}: {
  readonly current: 'mine' | 'opponents';
  /** The part's action in the title row, if any. */
  readonly action?: ReactNode;
  /** A line under the tabs, if any. */
  readonly children?: ReactNode;
}): JSX.Element {
  const t = useTranslations('games');
  return (
    <PageHeader title={t('title')} actions={action}>
      <div className="mt-2 flex flex-col gap-3">
        <GamesSwitch current={current} />
        {children}
      </div>
    </PageHeader>
  );
}
