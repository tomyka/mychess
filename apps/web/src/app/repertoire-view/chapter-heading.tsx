'use client';

import type { Chapter, Standing } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, Ref } from 'react';
import { chapterLabel, type ChapterNames } from '../../lib/chapter-label';
import { BACK_ICON, Icon } from '../line-icon';
import { TEXT_LINK } from '../settings/styles';
import { StandingLine } from '../standing-line';

/**
 * The open chapter's head (R-275): "All chapters" back to the list, then
 * "Ch 2/6 · <title>" wrapped in full, then its standing for a player who
 * trains it. The heading takes focus when the chapter is opened from the
 * list (`headingRef`), so a keyboard or screen-reader user lands on it.
 */
export function ChapterHeading({
  chapters,
  chapter,
  names,
  standing,
  onAll,
  headingRef,
}: {
  readonly chapters: readonly Chapter[];
  readonly chapter: Chapter;
  /** What titles the chapters (decision 17, R-158). */
  readonly names: ChapterNames;
  readonly standing: Standing | undefined;
  readonly onAll: () => void;
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
}): JSX.Element {
  const t = useTranslations();
  const index = chapters.findIndex((c) => c.id === chapter.id);
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={onAll} className={`${TEXT_LINK} gap-1`}>
        <Icon path={BACK_ICON} />
        {t('repertoires.chapters.all')}
      </button>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="break-words font-semibold focus:outline-none"
      >
        {t('repertoires.chapters.line', {
          index: index + 1,
          count: chapters.length,
          title: chapterLabel(t, names, chapters)(chapter),
        })}
      </h2>
      {standing === undefined ? null : (
        <StandingLine standing={standing} due={standing.counts.due} />
      )}
    </div>
  );
}
