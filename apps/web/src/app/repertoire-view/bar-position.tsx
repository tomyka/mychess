'use client';

import {
  pathOpening,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { MoveSan } from './move-glyphs';
import { moveLabel, moveLabelParts } from './move-label';

/**
 * Where the board is, at the left of the desktop bar while browsing
 * (R-263): the current move with its number ("7. Qc2"), and under it the
 * opening of the position as "ECO · name", the deepest named position the
 * path passes (a transposition is named). Each line truncates with an
 * ellipsis, so the bar never grows. Nothing at the chapter root; the move
 * alone where no opening names it. Hidden below `lg`: the phone's board
 * row keeps the steps alone (R-253).
 */
export function BarPosition({
  graph,
  chapterId,
  path,
}: {
  readonly graph: RepertoireGraph;
  readonly chapterId: string;
  readonly path: readonly RepertoireMove[];
}): JSX.Element | null {
  const t = useTranslations('repertoires.bar');
  const move = path.at(-1);
  if (move === undefined) return null;
  const opening = pathOpening(path);
  const label = moveLabel(graph, chapterId, path, move);
  const parts = moveLabelParts(graph, chapterId, path, move);
  const name =
    opening === null
      ? null
      : t('opening', { code: opening.code, name: opening.name });
  // Each line's title holds its full text, for a line cut by the ellipsis.
  return (
    <div className="hidden min-w-0 flex-1 lg:block">
      <p title={label} className="truncate text-sm/5 font-semibold">
        {`${parts.number} `}
        <MoveSan parts={parts.san} muted />
      </p>
      {name === null ? null : (
        <p title={name} className="truncate text-xs/4 text-fg-muted">
          {name}
        </p>
      )}
    </div>
  );
}
