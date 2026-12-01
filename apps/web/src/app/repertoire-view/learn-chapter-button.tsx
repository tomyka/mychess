'use client';

import {
  CHAPTER_REFUSALS,
  type Chapter,
  type ChapterLearnState,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { chapterLabel, type ChapterNames } from '../../lib/chapter-label';
import { learnPath } from '../../lib/routes';
import type { RepertoireTraining } from '../../server/training';
import { COMPACT_TONAL } from '../buttons';
import type { ScreenState } from './screen-state';

/** A chapter's title by id, for "Finish <title> first". */
export type TitleOf = (chapterId: string) => string;

/**
 * A chapter's title by id, as `title` writes it; the id itself for a
 * chapter `chapters` does not hold (a stale answer, never shown otherwise).
 */
const titleById =
  (
    chapters: readonly Chapter[],
    title: (chapter: Chapter) => string,
  ): TitleOf =>
  (chapterId) => {
    const chapter = chapters.find((c) => c.id === chapterId);
    return chapter === undefined ? chapterId : title(chapter);
  };

/**
 * Each chapter's title by id as the page titles it (decision 17, R-158),
 * for "Finish <title> first": the chapter list and Learn chapter share it.
 */
export function useTitleOf(
  chapters: readonly Chapter[],
  names: ChapterNames,
): TitleOf {
  const t = useTranslations();
  return titleById(chapters, chapterLabel(t, names, chapters));
}

/**
 * Why a chapter may not be learned now, in words: the chapter in progress
 * to finish first (R-270) or that the day's chapters are used (R-269);
 * null when it may be learned or has nothing new.
 */
function useLearnReason(
  titleOf: TitleOf,
): (state: ChapterLearnState) => string | null {
  const t = useTranslations('training.chapter');
  return (state) => {
    if (state.ok) return null;
    const { refusal } = state;
    switch (refusal.reason) {
      case CHAPTER_REFUSALS.inProgress:
        return t('finishFirst', { title: titleOf(refusal.chapterId) });
      case CHAPTER_REFUSALS.noneLeftToday:
        return t('noneLeftToday');
      case CHAPTER_REFUSALS.nothingNew:
        return null;
    }
  };
}

/**
 * What a chapter row says of its learning (R-270, R-275): "In progress" on
 * the chapter in progress, "Finish <title> first" on a chapter refused
 * while another is in progress, else nothing. A chapter refused because
 * the day's chapters are used says nothing: the summary's one limit line
 * says it for every chapter.
 */
export function useLearnNote(
  titleOf: TitleOf,
): (state: ChapterLearnState | undefined) => string | null {
  const t = useTranslations('training.chapter');
  const reason = useLearnReason(titleOf);
  return (state) => {
    if (state === undefined) return null;
    if (state.ok) return state.value.kind === 'continue' ? t('current') : null;
    return state.refusal.reason === CHAPTER_REFUSALS.inProgress
      ? reason(state)
      : null;
  };
}

/**
 * Learn chapter (N) (R-272, R-275): a link that starts or continues the
 * chapter's learning, with its new moves; tonal, as Review is the page's
 * one filled button (R-264, R-275). While another chapter is in progress or the
 * day's chapters are used it is unavailable (aria-disabled, so it stays
 * focusable) and described by its reason beside it; nothing when the
 * chapter has nothing new. The state is the server's answer
 * (chapterLearnStates): no rule is decided here.
 */
export function LearnChapterButton({
  repertoireId,
  chapterId,
  state,
  titleOf,
}: {
  readonly repertoireId: string;
  readonly chapterId: string;
  readonly state: ChapterLearnState;
  readonly titleOf: TitleOf;
}): JSX.Element | null {
  const t = useTranslations('training.chapter');
  const reasonId = useId();
  const reason = useLearnReason(titleOf)(state);
  if (state.ok)
    return (
      <Link
        href={learnPath(repertoireId, { chapterId })}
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

/** The open chapter's id while the view browses a chapter; else null. */
const browsedChapter = (state: ScreenState): string | null =>
  state.mode === 'browse' && state.view === 'chapter' ? state.chapterId : null;

/** What the open chapter's Learn chapter is about. */
export interface LearnTarget {
  readonly repertoireId: string;
  readonly chapterId: string;
  /** The server's answer for the chapter (chapterLearnStates). */
  readonly state: ChapterLearnState;
}

/**
 * The open chapter's Learn chapter (R-275), while a player who may train
 * the repertoire now browses it; null on the chapter list, in builder
 * mode, for a viewer who does not train it or while it is paused (its
 * loader gives nothing to train, R-46).
 */
export function learnTarget(
  state: ScreenState,
  training: RepertoireTraining | null | undefined,
): LearnTarget | null {
  const trainable = training?.trainable ?? null;
  const chapterId = browsedChapter(state);
  if (trainable === null || chapterId === null) return null;
  const learn = trainable.learnStates[chapterId];
  return learn === undefined
    ? null
    : { repertoireId: trainable.repertoireId, chapterId, state: learn };
}

/**
 * Learn chapter for `target`, the chapter to finish first titled as the
 * page titles it: what the desktop bar ends with and what sits under the
 * move list below `lg`.
 */
export function OpenChapterLearn({
  target,
  chapters,
  names,
}: {
  readonly target: LearnTarget;
  readonly chapters: readonly Chapter[];
  /** What titles the chapters (decision 17, R-158). */
  readonly names: ChapterNames;
}): JSX.Element | null {
  const titleOf = useTitleOf(chapters, names);
  return <LearnChapterButton {...target} titleOf={titleOf} />;
}
