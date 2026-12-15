'use client';

import type { InProgressRefusal, StartState } from '@mychess/chess';
import type { RepertoireKind } from '@mychess/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';
import {
  assignedVariationRoute,
  importIntoRoute,
  repertoireVariationRoute,
  repertoireRoute,
  ROUTES,
} from '../../lib/routes';
import {
  HERO_PRIMARY_BUTTON,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from '../buttons';
import { useVariationRefusalText } from '../variation-refusal-text';
import { CARD } from '../surfaces';
import type { TrainingLinks } from './drill';
import { useReviewTime } from './review-time';

/** The repertoire a page is scoped to: which one, whose, and its variations' titles. */
export interface ScopedRepertoire {
  readonly id: string;
  readonly kind: RepertoireKind;
  readonly variationTitles: Readonly<Record<string, string>>;
}

/** The scoped repertoire's own page, opened on `variationId`. */
const variationHref = (
  scoped: ScopedRepertoire,
  variationId: string,
): string =>
  scoped.kind === 'own'
    ? repertoireVariationRoute(scoped.id, variationId)
    : assignedVariationRoute(scoped.id, variationId);

/** A start state with nothing to drill. */
type EmptyState = Exclude<StartState, { readonly kind: 'drill' }>;

/**
 * An empty state's card: Nothing due is Today's accent hero (its text and
 * buttons in the accent's foreground), the others a plain surface card
 * (docs/design/training-screen.md, States).
 */
const EMPTY_CLASS = {
  hero: 'flex flex-col gap-3 rounded-card bg-accent p-5 text-accent-fg shadow-card',
  plain: `${CARD} flex flex-col gap-3 p-5`,
} as const;

function Empty({
  title,
  tone = 'plain',
  children,
}: {
  readonly title: string;
  readonly tone?: keyof typeof EMPTY_CLASS;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <section
      aria-labelledby="training-empty"
      className={EMPTY_CLASS[tone]}
      data-tone={tone}
    >
      <h2 id="training-empty" className="font-display text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Review with nothing due: when the next one is, and a variation to learn if one may start. */
function NothingDue({
  toLearn,
  nextDue,
  learnHref,
}: {
  readonly toLearn: number;
  readonly nextDue: Date | null;
  readonly learnHref: string;
}): JSX.Element {
  const t = useTranslations('training.empty.nothingDue');
  const reviewTime = useReviewTime();
  return (
    <Empty title={t('title')} tone="hero">
      {nextDue === null ? null : (
        <p className="text-accent-fg">
          {t('next', { when: reviewTime(nextDue) })}
        </p>
      )}
      {toLearn > 0 ? (
        <Link href={learnHref} className={`${HERO_PRIMARY_BUTTON} self-start`}>
          {t('learn')}
        </Link>
      ) : null}
    </Empty>
  );
}

/**
 * No move of the player's side: the way to add some. An assigned
 * repertoire is the coach's to change, so it offers only the way back.
 */
function NoMoves({
  scoped,
}: {
  readonly scoped: ScopedRepertoire | null;
}): JSX.Element {
  const t = useTranslations('training.empty.noMoves');
  if (scoped === null)
    return (
      <Empty title={t('title')}>
        <p>{t('bodyAll')}</p>
        <Link
          href={ROUTES.repertoires}
          className={`${PRIMARY_BUTTON} self-start`}
        >
          {t('repertoires')}
        </Link>
      </Empty>
    );
  if (scoped.kind === 'assigned')
    return (
      <Empty title={t('title')}>
        <p>{t('bodyAssigned')}</p>
      </Empty>
    );
  return (
    <Empty title={t('title')}>
      <p>{t('body')}</p>
      <div className="flex flex-wrap gap-3">
        <Link href={repertoireRoute(scoped.id)} className={PRIMARY_BUTTON}>
          {t('edit')}
        </Link>
        <Link href={importIntoRoute(scoped.id)} className={SECONDARY_BUTTON}>
          {t('import')}
        </Link>
      </div>
    </Empty>
  );
}

function Notice({
  kind,
}: {
  readonly kind: 'limitReached' | 'nothingLeft' | 'nothingTracked';
}): JSX.Element {
  const t = useTranslations(`training.empty.${kind}`);
  return (
    <Empty title={t('title')}>
      <p className="text-fg-muted">{t('body')}</p>
    </Empty>
  );
}

/**
 * The variation asked for waits on another in progress (R-270): the variation
 * to finish, by its title, and the way to it on the repertoire's page.
 */
function VariationInProgress({
  refusal,
  scoped,
}: {
  readonly refusal: InProgressRefusal;
  readonly scoped: ScopedRepertoire | null;
}): JSX.Element {
  const t = useTranslations('training');
  const refusalText = useVariationRefusalText(
    (id) => scoped?.variationTitles[id] ?? null,
  );
  return (
    <Empty title={refusalText(refusal)}>
      <p className="text-fg-muted">{t('empty.variationInProgress.body')}</p>
      {scoped === null ? null : (
        <Link
          href={variationHref(scoped, refusal.variationId)}
          className={`${PRIMARY_BUTTON} self-start`}
        >
          {t('empty.variationInProgress.open')}
        </Link>
      )}
    </Empty>
  );
}

export interface EmptyPanelProps {
  readonly state: EmptyState;
  readonly nextDue: Date | null;
  readonly links: TrainingLinks;
  /** The repertoire the page is scoped to, if any. */
  readonly scoped: ScopedRepertoire | null;
}

/** The panel of an empty state (docs/design/training-screen.md, States). */
export function EmptyPanel({
  state,
  nextDue,
  links,
  scoped,
}: EmptyPanelProps): JSX.Element {
  switch (state.kind) {
    case 'nothingDue':
      return (
        <NothingDue
          toLearn={state.toLearn}
          nextDue={nextDue}
          learnHref={links.learn}
        />
      );
    case 'noMoves':
      return <NoMoves scoped={scoped} />;
    case 'limitReached':
    case 'nothingLeft':
    case 'nothingTracked':
      return <Notice kind={state.kind} />;
    case 'variationInProgress':
      return <VariationInProgress refusal={state.refusal} scoped={scoped} />;
  }
}
