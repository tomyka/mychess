import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { CardSkeletons } from '../../card-skeletons';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';

/** A card with a button: 212px on a phone, 190px from md (plan Task 0). */
const CARD = 'h-[212px] md:h-[190px] rounded-card bg-sunken';

/** The four cards drawn while the list loads; they never reorder. */
const CARDS = ['a', 'b', 'c', 'd'] as const;

/** A header button's place, so the title wraps as on the loaded page. */
const BUTTON = 'h-11 shrink-0 rounded-control bg-sunken';

// My repertoires while it loads (docs/design/repertoire-screen.md,
// States): the header with its New and Import PGN in their sizes, the side
// filter (44px, its own width from sm: three min-w-28 segments, 336px),
// then a section's heading and four cards in their measured heights, two
// columns from md, at the page's spacing. No spinner.
export default function RepertoiresLoading(): JSX.Element {
  const t = useTranslations('repertoires.list');
  return (
    <main aria-busy="true" className={`${CONTENT} gap-4`}>
      <PageHeader
        title={t('title')}
        actions={
          <>
            <div aria-hidden="true" className={`${BUTTON} w-[122px]`} />
            <div aria-hidden="true" className={`${BUTTON} w-[66px]`} />
          </>
        }
      >
        <p className="text-fg-muted">{t('intro')}</p>
      </PageHeader>
      <CardSkeletons sizes={['h-11 w-full sm:w-84']} />
      <div aria-hidden="true" className="flex flex-col gap-3">
        <div className="h-[26px] w-40 rounded-control bg-sunken" />
        <div className="grid gap-3 md:grid-cols-2">
          {CARDS.map((key) => (
            <div key={key} className={CARD} />
          ))}
        </div>
      </div>
    </main>
  );
}
