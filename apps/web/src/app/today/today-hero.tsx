'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Fragment, useId, type JSX, type ReactNode } from 'react';
import { learnPath, ROUTES, trainingPath } from '../../lib/routes';
import type { TodaySummary } from '../../server/training';
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../buttons';
import { useReviewTime } from '../training/review-time';
import type { HeroState } from './hero-state';
import { TodayForecast } from './today-forecast';

interface HeroProps {
  readonly state: HeroState;
  readonly summary: TodaySummary;
}

/** The hero's main button: full width on a phone, fitted to its label from sm. */
const MAIN_BUTTON = `${PRIMARY_BUTTON} w-full sm:w-auto`;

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

/** The card's headline: the due count, the welcome, or that nothing is due. */
function Lead({ state, summary }: HeroProps): JSX.Element {
  const t = useTranslations();
  if (state === 'due')
    return (
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-display text-hero font-bold tabular-nums">
          {summary.due}
        </span>{' '}
        <span className="text-fg-muted">
          {t('training.today.reviews', {
            count: summary.due,
            minutes: summary.minutes,
          })}
        </span>
      </p>
    );
  if (state === 'empty') return <p className="text-lg">{t('today.welcome')}</p>;
  return (
    <div>
      <p className="text-xl font-semibold">
        {state === 'learn'
          ? t('training.today.nothingDue')
          : t('today.allDone')}
      </p>
      <NextReview next={summary.nextDue} />
    </div>
  );
}

/**
 * The variation the next repertoire in learn order may learn today, main or
 * second button, or the hold's override link: a learn pass over that
 * variation alone (R-239, R-273, R-302).
 */
function LearnLink({
  learn,
  className,
  held,
}: {
  readonly learn: NonNullable<TodaySummary['learn']>;
  readonly className: string;
  /** Learning is held (R-302): the link says it overrides the hold. */
  readonly held: boolean;
}): JSX.Element {
  const t = useTranslations('training.today');
  return (
    <Link
      href={learnPath(learn.repertoireId, { variationId: learn.variationId })}
      className={className}
    >
      {t(held ? 'learnAnyway' : 'learn')}
    </Link>
  );
}

/**
 * The hero's Learn button, when the summary names a variation to learn
 * today (R-273) and learning is not held: held, the override is a link on
 * the muted line instead (R-302).
 */
function HeroLearn({ state, summary }: HeroProps): JSX.Element | null {
  const { learn } = summary;
  if (state === 'empty' || learn === null || summary.learningHeld) return null;
  return (
    <LearnLink
      learn={learn}
      className={state === 'due' ? SECONDARY_BUTTON : MAIN_BUTTON}
      held={false}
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
        <Link href={trainingPath('review')} className={MAIN_BUTTON}>
          {t('training.today.start')}
        </Link>
      ) : null}
      {state === 'empty' ? (
        <>
          <Link href={ROUTES.repertoires} className={MAIN_BUTTON}>
            {t('today.create')}
          </Link>
          <Link href={ROUTES.repertoireImport} className={SECONDARY_BUTTON}>
            {t('today.import')}
          </Link>
        </>
      ) : null}
      <HeroLearn state={state} summary={summary} />
    </div>
  );
}

/** That learning is held (R-302), with the override when a variation may be learned. */
function HoldFact({
  summary,
}: {
  readonly summary: TodaySummary;
}): JSX.Element {
  const t = useTranslations('training.today');
  return (
    <>
      {t('onHold')}
      {summary.learn === null ? null : (
        <>
          {' '}
          <LearnLink
            learn={summary.learn}
            className="font-medium text-accent underline"
            held
          />
        </>
      )}
    </>
  );
}

/**
 * The facts that apply, in order: how many of today's due moves come from
 * the player's games (R-315), the backlog behind today's share (R-300,
 * R-302), the learning hold and its override (R-302), and the pace (R-301).
 */
function useFacts(summary: TodaySummary): [string, ReactNode][] {
  const t = useTranslations('training');
  const facts: [string, ReactNode][] = [];
  if (summary.fromGames > 0)
    facts.push([
      'fromGames',
      t('today.fromGames', { count: summary.fromGames }),
    ]);
  if (summary.waiting > summary.due)
    facts.push([
      'backlog',
      t(summary.due === 0 ? 'today.budgetDone' : 'today.backlog', {
        waiting: summary.waiting,
        days: summary.catchUpDays,
      }),
    ]);
  if (summary.learningHeld)
    facts.push(['hold', <HoldFact summary={summary} />]);
  const { pace } = summary;
  facts.push([
    'pace',
    t('today.pace', {
      pace: t(
        pace === 'custom'
          ? 'settings.pace.custom'
          : `settings.pace.${pace}.name`,
      ),
    }),
  ]);
  return facts;
}

/** The one muted line under the buttons: the facts joined by " · ". */
function Facts({ summary }: { readonly summary: TodaySummary }): JSX.Element {
  const t = useTranslations('training.today');
  const facts = useFacts(summary);
  return (
    <p className="text-sm text-fg-muted">
      {facts.map(([key, fact], index) => (
        <Fragment key={key}>
          {index === 0 ? null : t('separator')}
          {fact}
        </Fragment>
      ))}
    </p>
  );
}

/**
 * Whether the hero shows the week ahead (R-311 part 3): with Reviews due,
 * or all done while Reviews still wait or lie ahead.
 */
const showsForecast = (state: HeroState, summary: TodaySummary): boolean =>
  state === 'due' ||
  (state === 'done' && (summary.waiting > 0 || summary.nextDue !== null));

/**
 * Today's hero card (spec, "The hero card"; R-142, R-148, R-311, U1-M1-3):
 * a surface card headed "Today's review" in every state, while the count
 * is the visual headline; its buttons follow the state, one muted line
 * gives the facts, and the week ahead sits under it on a phone and beside
 * it from md.
 */
export function TodayHero({ state, summary }: HeroProps): JSX.Element {
  const t = useTranslations('training.today');
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-card border border-card-edge bg-surface p-5 shadow-card md:flex-row md:gap-6"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <h2 id={titleId} className="text-sm font-medium text-fg-muted">
          {t('title')}
        </h2>
        <Lead state={state} summary={summary} />
        <Actions state={state} summary={summary} />
        {state === 'empty' ? null : <Facts summary={summary} />}
      </div>
      {showsForecast(state, summary) ? (
        <TodayForecast counts={summary.forecast} />
      ) : null}
    </section>
  );
}
