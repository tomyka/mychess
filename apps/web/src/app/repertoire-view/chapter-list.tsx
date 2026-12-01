'use client';

import type { Chapter, ChapterLearnState, Standing } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, Ref } from 'react';
import {
  chapterLabel,
  plainChapterLabel,
  type ChapterNames,
} from '../../lib/chapter-label';
import { SECONDARY_BUTTON } from '../buttons';
import { ChapterRow, type ChapterBuilder } from './chapter-row';
import { useLearnNote, useTitleOf } from './learn-chapter-button';

export type { ChapterBuilder } from './chapter-row';

export interface ChapterListProps {
  readonly chapters: readonly Chapter[];
  /** The chapter on the board, marked current. */
  readonly chapterId: string | null;
  /** What titles the chapters (decision 17, R-158). */
  readonly names: ChapterNames;
  /** Opens a chapter. */
  readonly onSelect: (chapterId: string) => void;
  /** Builder mode: add, rename and delete chapters. */
  readonly builder?: ChapterBuilder | undefined;
  /** Each chapter's standing by id, for a player who trains it (R-225). */
  readonly standings?: Readonly<Record<string, Standing>> | undefined;
  /**
   * Each chapter's Learn chapter state by id, as the server answered it,
   * for a player who may train it now (R-270, R-275).
   */
  readonly learnStates?:
    Readonly<Record<string, ChapterLearnState>> | undefined;
  /** The list, for focus to return to a row on the way back from a chapter. */
  readonly listRef?: Ref<HTMLUListElement> | undefined;
}

/**
 * The chapter list the repertoire page opens on (R-275): every chapter as
 * a row with its title in full (R-158), its progress (R-225) and, while it
 * may be trained, the chapter in progress and the chapter to finish
 * first on a refused one (R-270); always open; a row opens its chapter. No scroller of its own:
 * the panel scrolls. In builder mode each row renames in place and
 * deletes after a confirmation, and Add chapter ends the list.
 */
export function ChapterList({
  chapters,
  chapterId,
  names,
  onSelect,
  builder,
  standings,
  learnStates,
  listRef,
}: ChapterListProps): JSX.Element | null {
  const t = useTranslations();
  const note = useLearnNote(useTitleOf(chapters, names));
  if (chapters.length === 0) return null;
  const title = chapterLabel(t, names, chapters);
  const name = plainChapterLabel(t, names);
  return (
    <div className="flex flex-col gap-2">
      <ul
        ref={listRef}
        aria-label={t('repertoires.chapters.title')}
        className="flex flex-col divide-y divide-border"
      >
        {chapters.map((c) => (
          <li key={c.id}>
            <ChapterRow
              chapter={c}
              current={c.id === chapterId}
              title={title(c)}
              name={name(c)}
              onChoose={onSelect}
              builder={builder}
              standing={standings?.[c.id]}
              learnNote={note(learnStates?.[c.id])}
            />
          </li>
        ))}
      </ul>
      {builder === undefined ? null : (
        <button
          type="button"
          disabled={builder.disabled}
          onClick={() => {
            builder.onAdd();
          }}
          className={`${SECONDARY_BUTTON} self-start`}
        >
          {t('repertoires.chapters.add')}
        </button>
      )}
    </div>
  );
}
