'use client';

// What the repertoire page says about the board: its accessible name, the
// cursor square, and each step for screen readers.
import type { Key } from '@lichess-org/chessground/types';
import { chapterChildren, chapterOf, pathMoveText } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { chapterLabel, type ChapterNames } from '../../lib/chapter-label';
import { useSquareWords } from '../board/square-words';
import type { ScreenState } from './screen-state';

/** The board's accessible name, and what to say for the cursor square. */
export interface BoardWords {
  readonly label: string;
  readonly describe: (square: Key) => string;
}

/** The board's accessible name and its cursor announcement. */
export function useBoardWords(
  name: string,
  state: ScreenState,
  fen: string,
  names: ChapterNames,
): BoardWords {
  const t = useTranslations();
  const describe = useSquareWords(fen);
  const chapter =
    state.chapterId === null
      ? undefined
      : chapterOf(state.graph, state.chapterId);
  return {
    label:
      chapter === undefined
        ? t('repertoires.board.labelNoChapter', { name })
        : t('repertoires.board.label', {
            name,
            chapter: chapterLabel(t, names, state.graph.chapters)(chapter),
          }),
    describe,
  };
}

/**
 * The last step for screen readers as the move list writes it (R-268):
 * "6. Be2!", and "end of line" at a leaf.
 */
export function Announcer({
  state,
}: {
  readonly state: ScreenState;
}): JSX.Element {
  const t = useTranslations('repertoires.nav');
  const last = state.path.at(-1);
  let text = '';
  if (last !== undefined && state.chapterId !== null) {
    const move = pathMoveText(state.graph, state.chapterId, state.path, last);
    const leaf =
      chapterChildren(state.graph)(state.chapterId)(last.to).length === 0;
    text = leaf ? t('endOfLine', { move }) : move;
  }
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
