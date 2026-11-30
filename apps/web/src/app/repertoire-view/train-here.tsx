'use client';

import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import {
  KnowThisInline,
  useKnowChoices,
  type KnowThisProps,
} from './know-this';
import { LearnLink } from './learn-link';

export type TrainHereProps = KnowThisProps;

/**
 * Train here (spec, "Train here (browse)"): Learn this line and Learn this
 * chapter (R-206) as text links (R-264), each only while it would teach
 * something today, and,
 * below `lg`, one "I know this" (R-227) that opens the move, line and
 * chapter choices inline, each counted as it opens. On a desktop "I know
 * this" is at the end of the board bar instead (R-253, KnowThisInBar).
 */
export function TrainHere(props: TrainHereProps): JSX.Element {
  const { training, graph, chapterId } = props;
  const t = useTranslations('training.know');
  const { line, choices } = useKnowChoices(props);
  return (
    // On a desktop only the Learn links stay (I know this is in the bar):
    // with none, the section is hidden, so it adds no gap to the scroller.
    <section
      aria-label={t('section')}
      className="flex flex-wrap gap-x-4 gap-y-2 lg:hidden lg:has-[>a]:flex"
    >
      {line === null ? null : (
        <LearnLink
          training={training}
          graph={graph}
          focus={{ chapterId, lineIndex: line }}
        />
      )}
      <LearnLink training={training} graph={graph} focus={{ chapterId }} />
      <KnowThisInline choices={choices} />
    </section>
  );
}
