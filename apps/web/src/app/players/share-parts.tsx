'use client';

import type { PlayerOutcome } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';

/** A row of the drill-down (R-328): the chosen one tinted and edged in accent. */
export const DRILL_ROW =
  'flex min-h-touch w-full min-w-0 flex-1 items-center gap-3 rounded-control border-2 border-transparent px-3 py-2 text-left hover:border-border-strong aria-pressed:border-accent aria-pressed:bg-accent-subtle forced-colors:aria-pressed:border-[Highlight]';

/** A level's heading over its rows. */
export const LEVEL_TITLE =
  'text-sm font-semibold tracking-wide text-fg-muted uppercase';

/** The chevron a phone row shows: it opens the next level. */
export function Chevron(): JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="mr-1 size-2 shrink-0 -rotate-45 border-r-2 border-b-2 border-fg-muted lg:hidden"
    />
  );
}

/** A share as a bar and its percentage, for the eye; the words are the caller's. */
export function ShareBar({ share }: { readonly share: number }): JSX.Element {
  const t = useTranslations('fide');
  const percent = Math.round(share * 100);
  return (
    <span aria-hidden="true" className="flex items-center gap-3">
      <span className="h-1.5 flex-1 overflow-hidden rounded-pill bg-border">
        <span
          className="block h-full bg-accent"
          style={{ width: `${String(percent)}%` }}
        />
      </span>
      <span className="w-10 text-right text-sm font-semibold tabular-nums">
        {t('percent', { percent })}
      </span>
    </span>
  );
}

/** A group's score at a glance: its numbers in the results' colours. */
const SCORE_TAGS = {
  w: (chunks: ReactNode) => (
    <span className="text-success" data-outcome="win">
      {chunks}
    </span>
  ),
  d: (chunks: ReactNode) => (
    <span className="text-fg" data-outcome="draw">
      {chunks}
    </span>
  ),
  l: (chunks: ReactNode) => (
    <span className="text-error" data-outcome="loss">
      {chunks}
    </span>
  ),
};

/** A group's game count and score: numbers for the eye, words for a screen reader. */
export function ScoreLine({
  count,
  score,
}: {
  readonly count: number;
  readonly score: Readonly<Record<PlayerOutcome, number>>;
}): JSX.Element {
  const t = useTranslations('fide');
  const values = { count, ...score };
  return (
    <>
      <span aria-hidden="true" className="text-sm text-fg-muted">
        {t.rich('groupGlance', { ...values, ...SCORE_TAGS })}
      </span>
      <span className="sr-only">{t('groupSummary', values)}</span>
    </>
  );
}

/** "Most likely" on the top row of a level. */
export function MostLikely(): JSX.Element {
  const t = useTranslations('fide');
  return (
    <span className="shrink-0 rounded-pill bg-accent-subtle px-2 text-xs font-semibold text-accent">
      {t('mostLikely')}
    </span>
  );
}
