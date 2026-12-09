'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { learnPath, ROUTES, trainingPath } from '../../lib/routes';
import type { TodaySummary } from '../../server/training';
import { HERO_PRIMARY_BUTTON, HERO_SECONDARY_BUTTON } from '../buttons';
import { useReviewTime } from '../training/review-time';
import type { HeroState } from './hero-state';

interface HeroProps {
  readonly state: HeroState;
  readonly summary: TodaySummary;
}

/** When the next review is, when one is scheduled. */
function NextReview({
  next,
}: {
  readonly next: Date | null;
}): JSX.Element | null {
  const t = useTranslations('training.today');
  const reviewTime = useReviewTime();
  return next === null ? null : <p>{t('next', { when: reviewTime(next) })}</p>;
}

/**
 * The backlog behind today's share (R-300, R-302): how many Reviews wait in
 * all and how many days clearing them takes; nothing when today's share is
 * everything that is due.
 */
function Backlog({
  summary,
}: {
  readonly summary: TodaySummary;
}): JSX.Element | null {
  const t = useTranslations('training.today');
  if (summary.waiting <= summary.due) return null;
  return (
    <p>
      {t(summary.due === 0 ? 'budgetDone' : 'backlog', {
        waiting: summary.waiting,
        days: summary.catchUpDays,
      })}
    </p>
  );
}

/** The pace chip (R-301): the player's pace, set in Settings. */
function PaceChip({
  pace,
}: {
  readonly pace: TodaySummary['pace'];
}): JSX.Element {
  const t = useTranslations('training');
  return (
    <p className="self-start rounded-pill border border-current px-3 py-1 text-sm font-medium">
      {t('today.pace', {
        pace: t(
          pace === 'custom'
            ? 'settings.pace.custom'
            : `settings.pace.${pace}.name`,
        ),
      })}
    </p>
  );
}

/** The card's headline: the due count, the welcome, or that nothing is due. */
function Lead({ state, summary }: HeroProps): JSX.Element {
  const t = useTranslations();
  if (state === 'due')
    return (
      <div>
        <p className="text-4xl font-bold">
          {t('today.dueCount', { count: summary.due })}
        </p>
        <p>{t('today.minutes', { minutes: summary.minutes })}</p>
        <Backlog summary={summary} />
      </div>
    );
  if (state === 'empty') return <p className="text-lg">{t('today.welcome')}</p>;
  return (
    <div>
      <p className="text-xl font-semibold">
        {state === 'learn'
          ? t('training.today.nothingDue')
          : t('today.allDone')}
      </p>
      <Backlog summary={summary} />
      <NextReview next={summary.nextDue} />
    </div>
  );
}

/**
 * The variation the next repertoire in learn order may learn today, main or
 * second button: a learn pass over that variation alone (R-239, R-273).
 */
function LearnLink({
  repertoireId,
  variationId,
  className,
  held,
}: {
  readonly repertoireId: string;
  readonly variationId: string;
  readonly className: string;
  /** Learning is held (R-302): the button says it overrides the hold. */
  readonly held: boolean;
}): JSX.Element {
  const t = useTranslations('training.today');
  return (
    <Link href={learnPath(repertoireId, { variationId })} className={className}>
      {t(held ? 'learnAnyway' : 'learn')}
    </Link>
  );
}

/** The hero's Learn, when the summary names a variation to learn today (R-273). */
function HeroLearn({ state, summary }: HeroProps): JSX.Element | null {
  const { learn } = summary;
  if (state === 'empty' || learn === null) return null;
  return (
    <LearnLink
      repertoireId={learn.repertoireId}
      variationId={learn.variationId}
      className={state === 'due' ? HERO_SECONDARY_BUTTON : HERO_PRIMARY_BUTTON}
      held={summary.learningHeld}
    />
  );
}

/** The state's buttons: none when all is done. */
function Actions({ state, summary }: HeroProps): JSX.Element | null {
  const t = useTranslations();
  if (state === 'done') return null;
  return (
    <div className="flex flex-wrap gap-3">
      {state === 'due' ? (
        <Link href={trainingPath('review')} className={HERO_PRIMARY_BUTTON}>
          {t('training.today.start')}
        </Link>
      ) : null}
      {state === 'empty' ? (
        <>
          <Link href={ROUTES.repertoires} className={HERO_PRIMARY_BUTTON}>
            {t('today.create')}
          </Link>
          <Link
            href={ROUTES.repertoireImport}
            className={HERO_SECONDARY_BUTTON}
          >
            {t('today.import')}
          </Link>
        </>
      ) : null}
      <HeroLearn state={state} summary={summary} />
    </div>
  );
}

/**
 * Today's hero card (spec, "The hero card"; R-142, R-148, U1-M1-3): an
 * accent card headed "Today's review" for screen readers in every state,
 * while the count is the visual headline; its buttons follow the state.
 */
export function TodayHero({ state, summary }: HeroProps): JSX.Element {
  const t = useTranslations('training.today');
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-card bg-accent p-5 text-accent-fg shadow-card"
    >
      <h2
        id={titleId}
        className="text-sm font-semibold uppercase tracking-wide"
      >
        {t('title')}
      </h2>
      <Lead state={state} summary={summary} />
      {summary.learningHeld ? (
        <p>{t('learnHeld', { waiting: summary.waiting })}</p>
      ) : null}
      <Actions state={state} summary={summary} />
      {state === 'empty' ? null : <PaceChip pace={summary.pace} />}
    </section>
  );
}
