import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { CardSkeletons } from '../../card-skeletons';
import { PageHeader } from '../../shell/page-header';
import { CONTENT } from '../../surfaces';

/**
 * A row with a button (R-311): its words, bar and counts, with the button
 * under them on a phone and beside them from sm.
 */
const ROW = 'h-[164px] sm:h-[112px] rounded-card bg-sunken';

/** The four rows drawn while the list loads; they never reorder. */
const ROWS = ['a', 'b', 'c', 'd'] as const;

/** A header button's place, so the title wraps as on the loaded page. */
const BUTTON = 'h-11 shrink-0 rounded-control bg-sunken';

// My repertoires while it loads (docs/design/repertoire-screen.md,
// States): the header with its New and Import PGN in their sizes, the side
// filter (44px, its own width from sm: three min-w-28 segments, 336px),
// then a section's heading and four rows in one column capped at 720px
// (R-311), at the page's spacing. No spinner.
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
      <div
        aria-hidden="true"
        className="flex w-full max-w-[720px] flex-col gap-3"
      >
        <div className="h-[26px] w-40 rounded-control bg-sunken" />
        <div className="flex flex-col gap-1">
          {ROWS.map((key) => (
            <div key={key} className={ROW} />
          ))}
        </div>
      </div>
    </main>
  );
}
