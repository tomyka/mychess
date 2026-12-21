import {
  isUnstarted,
  percentLearned,
  totalMoves,
  type Standing,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { MasteredBadge } from './mastered-badge';
import { LearnedBar } from './learned-bar';

/**
 * What the line says for a set with own moves, not mastered, learned to
 * `percent`: New with the size, or the share learned and the due count
 * when above zero. The repertoire page's summary row passes no due count
 * (its Review button says it).
 */
function useStandingText(
  standing: Standing,
  percent: number,
  due: number,
): string {
  const t = useTranslations('standing');
  if (isUnstarted(standing.counts))
    return t('new', { count: totalMoves(standing.counts) });
  return due > 0
    ? t('learnedDue', { percent, due })
    : t('learned', { percent });
}

/**
 * The muted line under the bar, for a set not mastered, ended by the
 * repertoire's mastered share when it has one (R-322): "40% learned · 8%
 * mastered".
 */
function StandingText({
  standing,
  percent,
  due,
  masteredShare,
}: {
  readonly standing: Standing;
  readonly percent: number;
  readonly due: number;
  readonly masteredShare: number | null;
}): JSX.Element {
  const t = useTranslations('standing');
  const text = useStandingText(standing, percent, due);
  return (
    <span className="text-sm text-fg-muted">
      {text}
      {masteredShare === null
        ? null
        : `${t('separator')}${t('mastered', { percent: masteredShare })}`}
    </span>
  );
}

/**
 * A repertoire's, variation's or player's progress (R-225, R-177): the bar,
 * then Mastered as Today's success pill (R-178), or one muted line: New
 * with the size while no own move is started (a move skipped by "I know
 * this" before R-274 is started, R-151), or the share learned and the
 * due count when above zero.
 * Nothing for a set without own moves. `bar={false}` drops the bar;
 * `bar="lg"` draws it on a desktop only, for the repertoire page's summary
 * row, which says the words alone on a phone (R-256): there the bar takes
 * the row's width and the words end it, on the bar's row (R-266).
 * `masteredShare`, given by that summary alone, ends the words (R-322).
 */
export function StandingLine({
  standing,
  due,
  bar = true,
  masteredShare = null,
}: {
  readonly standing: Standing;
  readonly due: number;
  readonly bar?: boolean | 'lg';
  readonly masteredShare?: number | null;
}): JSX.Element | null {
  const percent = percentLearned(standing.counts);
  if (percent === null) return null;
  const words = standing.mastered ? (
    <MasteredBadge />
  ) : (
    <StandingText
      standing={standing}
      percent={percent}
      due={due}
      masteredShare={masteredShare}
    />
  );
  if (!bar) return words;
  if (bar === 'lg')
    return (
      <span className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-3">
        <span className="hidden lg:block lg:flex-1">
          <LearnedBar percent={percent} />
        </span>
        {words}
      </span>
    );
  return (
    <span className="flex flex-col gap-1">
      <LearnedBar percent={percent} />
      {words}
    </span>
  );
}
