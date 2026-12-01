'use client';

import type { RepertoireGraph } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import type { TrainNow } from '../../server/training';
import { LearnLink } from './learn-link';

export interface TrainHereProps {
  readonly training: TrainNow;
  readonly graph: RepertoireGraph;
  readonly chapterId: string;
}

/**
 * Train here (spec, "Train here (browse)"): Learn this chapter (R-272) as
 * a text link (R-264), only while it would teach something today. "I know
 * this" is gone (R-274).
 */
export function TrainHere({
  training,
  graph,
  chapterId,
}: TrainHereProps): JSX.Element {
  const t = useTranslations('training.know');
  return (
    // Hidden without a Learn link, so an empty section adds no gap to the
    // scroller.
    <section
      aria-label={t('section')}
      className="hidden flex-wrap gap-x-4 gap-y-2 has-[>a]:flex"
    >
      <LearnLink training={training} graph={graph} focus={{ chapterId }} />
    </section>
  );
}
