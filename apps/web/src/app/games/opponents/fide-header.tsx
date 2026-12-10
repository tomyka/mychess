import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { GamesHeader } from '../games-header';

/**
 * Opponents' title row, shared by the page and its loading state: the
 * Games title with Opponents as the current tab (#434, #484), over what
 * the page does.
 */
export function FideHeader(): JSX.Element {
  const t = useTranslations('fide');
  return (
    <GamesHeader current="opponents">
      <p className="text-fg-muted">{t('intro')}</p>
    </GamesHeader>
  );
}
