'use client';

import {
  toLearnCount,
  type LearnFocus,
  type RepertoireGraph,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useMemo, type JSX } from 'react';
import { decodeLearnDay } from '../../lib/day-codec';
import { learnPath } from '../../lib/routes';
import { TEXT_LINK } from '../settings/styles';
import type { TrainNow } from '../../server/training';

/**
 * "Learn this chapter (n)" (R-272): the new moves learning the chapter
 * would teach now, its whole untracked moves when it may start or continue
 * (R-269, R-270); nothing when it may not. A text link, under the move
 * list: Review or Learn today in the summary is the page's one filled
 * button (R-264).
 */
export function LearnLink({
  training,
  graph,
  focus,
}: {
  readonly training: TrainNow;
  readonly graph: RepertoireGraph;
  /** The chapter to learn. */
  readonly focus: Omit<LearnFocus, 'repertoireId'>;
}): JSX.Element | null {
  const t = useTranslations('training.repertoire');
  const { repertoireId, learn } = training;
  const { chapterId } = focus;
  const count = useMemo(
    () =>
      // The page's repertoire alone, as its narrowed learning decodes: a
      // trainable one is active, so its chapter is planned.
      toLearnCount({
        ...decodeLearnDay(learn, [{ id: repertoireId, graph, active: true }]),
        focus: { repertoireId, chapterId },
      }),
    [repertoireId, graph, learn, chapterId],
  );
  if (count === 0) return null;
  return (
    <Link href={learnPath(repertoireId, focus)} className={TEXT_LINK}>
      {t('learnThisChapter', { count })}
    </Link>
  );
}
