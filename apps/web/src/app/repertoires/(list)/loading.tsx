import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { CardSkeletons } from '../../card-skeletons';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';

/** A card with a button: 212px on a phone, 190px from md (plan Task 0). */
const CARD = 'h-[212px] w-full md:h-[190px]';

// My repertoires while it loads (docs/design/repertoire-screen.md,
// States): the header, then the side filter (44px, its own width from sm:
// three min-w-28 segments, 336px) and three cards in their measured
// heights, at the page's spacing. No spinner.
export default function RepertoiresLoading(): JSX.Element {
  const t = useTranslations('repertoires.list');
  return (
    <main aria-busy="true" className={`${CONTENT} gap-4`}>
      <PageHeader title={t('title')}>
        <p className="text-fg-muted">{t('intro')}</p>
      </PageHeader>
      <CardSkeletons sizes={['h-11 w-full sm:w-84', CARD, CARD, CARD]} />
    </main>
  );
}
