'use client';

import {
  VARIATION_REFUSALS,
  type Variation,
  type VariationLearnState,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { variationLabel, type VariationNames } from '../../lib/variation-label';
import type { RepertoireTraining } from '../../lib/repertoire-training';
import { learnPath } from '../../lib/routes';
import { COMPACT_TONAL } from '../buttons';
import {
  useVariationRefusalText,
  type TitleOf,
} from '../variation-refusal-text';
import type { ScreenState } from './screen-state';

/**
 * Each variation's title by id as the page titles it (decision 17, R-158),
 * for "Finish <title> first": the variation list and Learn variation share it.
 * Null for a variation `variations` does not hold (a stale answer).
 */
export function useTitleOf(
  variations: readonly Variation[],
  names: VariationNames,
): TitleOf {
  const t = useTranslations();
  const title = variationLabel(t, names, variations);
  return (variationId) => {
    const variation = variations.find((c) => c.id === variationId);
    return variation === undefined ? null : title(variation);
  };
}

/**
 * What a variation row says of its learning (R-270, R-275): "In progress" on
 * the variation in progress, why it may not start as Learn variation says it,
 * else nothing. A variation refused because the day's variations are used
 * says nothing: the summary's one limit line says it for every variation.
 */
export function useLearnNote(
  titleOf: TitleOf,
): (state: VariationLearnState | undefined) => string | null {
  const t = useTranslations('training.variation');
  const refusalText = useVariationRefusalText(titleOf);
  return (state) => {
    if (state === undefined) return null;
    if (state.ok) return state.value.kind === 'continue' ? t('current') : null;
    return state.refusal.reason === SAID_BY_THE_SUMMARY
      ? null
      : refusalText(state.refusal);
  };
}

/** The refusal the summary's limit line says once for every variation row. */
const SAID_BY_THE_SUMMARY = VARIATION_REFUSALS.noneLeftToday;

/**
 * Learn variation (N) (R-272, R-275): a link that starts or continues the
 * variation's learning, with its new moves; tonal, as Review is the page's
 * one filled button (R-264, R-275). While another variation is in progress or the
 * day's variations are used it is unavailable (aria-disabled, so it stays
 * focusable) and described by its reason beside it; nothing when the
 * variation has nothing new. The state is the server's answer
 * (repertoireLearning's learnStates): no rule is decided here.
 */
export function LearnVariationButton({
  repertoireId,
  variationId,
  state,
  titleOf,
}: {
  readonly repertoireId: string;
  readonly variationId: string;
  readonly state: VariationLearnState;
  readonly titleOf: TitleOf;
}): JSX.Element | null {
  const t = useTranslations('training.variation');
  const reasonId = useId();
  const refusalText = useVariationRefusalText(titleOf);
  const reason = state.ok ? null : refusalText(state.refusal);
  if (state.ok)
    return (
      <Link
        href={learnPath(repertoireId, { variationId })}
        className={COMPACT_TONAL}
      >
        {t('learn', { count: state.value.count })}
      </Link>
    );
  if (reason === null) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={reasonId}
        className={`${COMPACT_TONAL} shrink-0`}
      >
        {t('learnPlain')}
      </button>
      <span id={reasonId} className="line-clamp-2 text-sm text-fg-muted">
        {reason}
      </span>
    </span>
  );
}

/** The open variation's id while the view browses a variation; else null. */
const browsedVariation = (state: ScreenState): string | null =>
  state.mode === 'browse' && state.view === 'variation'
    ? state.variationId
    : null;

/** What the open variation's Learn variation is about. */
export interface LearnTarget {
  readonly repertoireId: string;
  readonly variationId: string;
  /** The server's answer for the variation (repertoireLearning's learnStates). */
  readonly state: VariationLearnState;
}

/**
 * The open variation's Learn variation (R-275), while a player who may train
 * the repertoire now browses it; null on the variation list, in builder
 * mode, for a viewer who does not train it or while it is paused (its
 * loader gives nothing to train, R-46).
 */
export function learnTarget(
  state: ScreenState,
  training: RepertoireTraining | null | undefined,
): LearnTarget | null {
  const trainable = training?.trainable ?? null;
  const variationId = browsedVariation(state);
  if (trainable === null || variationId === null) return null;
  const learn = trainable.learnStates[variationId];
  return learn === undefined
    ? null
    : { repertoireId: trainable.repertoireId, variationId, state: learn };
}

/**
 * Learn variation for `target`, the variation to finish first titled as the
 * page titles it: what the desktop bar ends with and what sits under the
 * move list below `lg`.
 */
export function OpenVariationLearn({
  target,
  variations,
  names,
}: {
  readonly target: LearnTarget;
  readonly variations: readonly Variation[];
  /** What titles the variations (decision 17, R-158). */
  readonly names: VariationNames;
}): JSX.Element | null {
  const titleOf = useTitleOf(variations, names);
  return <LearnVariationButton {...target} titleOf={titleOf} />;
}
