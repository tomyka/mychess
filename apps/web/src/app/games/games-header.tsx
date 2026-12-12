import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import { PageHeader } from '../shell/page-header';

/**
 * The Games title row, shared by My games and its loading state (#434,
 * #484): the title "Games" with My games' Add beside it. Games holds My
 * games only; Players is a tab of its own (R-309).
 */
export function GamesHeader({
  action,
}: {
  /** The action in the title row, if any. */
  readonly action?: ReactNode;
}): JSX.Element {
  const t = useTranslations('games');
  return <PageHeader title={t('title')} actions={action} />;
}
