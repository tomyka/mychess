import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { PageHeader } from '../shell/page-header';

/**
 * The Players tab's title row, shared by the page and its loading state
 * (R-309): its own title over what the page does.
 */
export function PlayersHeader(): JSX.Element {
  const t = useTranslations('fide');
  return (
    <PageHeader title={t('title')}>
      <p className="mt-2 text-fg-muted">{t('intro')}</p>
    </PageHeader>
  );
}
