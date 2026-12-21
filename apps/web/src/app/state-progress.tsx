import {
  percentLearned,
  type ProgressCounts,
  type Standing,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { Fragment, type JSX } from 'react';
import { StateBar } from './coach/state-bar';
import { MasteredBadge } from './mastered-badge';

/** The counts in the bar's order (R-151), with each one's tone. */
const PARTS = [
  ['learned', 'neutral'],
  ['skipped', 'neutral'],
  ['due', 'due'],
  ['notStarted', 'neutral'],
] as const;

/** Each part tone's colour; neutral keeps the line's muted text. */
const TONES = { due: 'text-due', neutral: '' } as const;

/**
 * The counts under the bar, in words: only those above zero, joined by
 * " · " ("20 learned · 51 due · 54 to learn"); the due one in its tone.
 * Then the mastered share when there is one (R-322): "· 8% mastered".
 */
function CountsLine({
  id,
  counts,
  masteredShare,
}: {
  readonly id: string | undefined;
  readonly counts: ProgressCounts;
  readonly masteredShare: number | null;
}): JSX.Element {
  const t = useTranslations('stateProgress');
  const shown = PARTS.filter(([part]) => counts[part] > 0);
  return (
    <span id={id} className="text-sm text-pretty text-fg-muted">
      {shown.map(([part, tone], index) => (
        <Fragment key={part}>
          {index === 0 ? null : t('separator')}
          <span className={TONES[tone]} data-tone={tone}>
            {t(`part.${part}`, { count: counts[part] })}
          </span>
        </Fragment>
      ))}
      {masteredShare === null ? null : (
        <>
          {t('separator')}
          <span>{t('mastered', { percent: masteredShare })}</span>
        </>
      )}
    </span>
  );
}

/**
 * A repertoire's or a student's progress (R-311 part 1): the four-state bar
 * (R-151, R-281) at full width with the learned share in mono at its right
 * (R-177), then the counts in words under it, or the Mastered pill instead
 * (R-178). The bar is decorative: the share and the counts carry the
 * values, and `id` marks the words, for a link they describe. A
 * repertoire's row adds its mastered share to the counts (R-322); the
 * coach's lists give none. Nothing for a set without own moves.
 */
export function StateProgress({
  standing,
  id,
  masteredShare = null,
}: {
  readonly standing: Standing;
  readonly id?: string;
  /** The repertoire's mastered share (R-322); null or absent shows none. */
  readonly masteredShare?: number | null;
}): JSX.Element | null {
  const t = useTranslations('stateProgress');
  const percent = percentLearned(standing.counts);
  if (percent === null) return null;
  return (
    <div className="flex w-full flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <StateBar counts={standing.counts} size="header" />
        </div>
        <span className="sr-only">{t('percentLabel', { percent })}</span>
        <span
          aria-hidden="true"
          className="shrink-0 font-mono text-sm text-fg-muted tabular-nums"
        >
          {t('percent', { percent })}
        </span>
      </div>
      {standing.mastered ? (
        <span id={id} className="flex">
          <MasteredBadge />
        </span>
      ) : (
        <CountsLine
          id={id}
          counts={standing.counts}
          masteredShare={masteredShare}
        />
      )}
    </div>
  );
}
