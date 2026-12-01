'use client';

// What the repertoire page says about the board: its accessible name, the
// cursor square, and each step for screen readers.
import type { Key } from '@lichess-org/chessground/types';
import { variationChildren, variationOf, pathMoveText } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { variationLabel, type VariationNames } from '../../lib/variation-label';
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
  names: VariationNames,
): BoardWords {
  const t = useTranslations();
  const describe = useSquareWords(fen);
  const variation =
    state.variationId === null
      ? undefined
      : variationOf(state.graph, state.variationId);
  return {
    label:
      variation === undefined
        ? t('repertoires.board.labelNoVariation', { name })
        : t('repertoires.board.label', {
            name,
            variation: variationLabel(
              t,
              names,
              state.graph.variations,
            )(variation),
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
  if (last !== undefined && state.variationId !== null) {
    const move = pathMoveText(state.graph, state.variationId, state.path, last);
    const leaf =
      variationChildren(state.graph)(state.variationId)(last.to).length === 0;
    text = leaf ? t('endOfLine', { move }) : move;
  }
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}
