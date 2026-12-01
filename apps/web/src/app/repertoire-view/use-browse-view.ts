'use client';

import type { RepertoireGraph, Side } from '@mychess/chess';
import { useReducer } from 'react';
import type { MessageKey } from '../../i18n/message-key';
import { initialState, screenReducer, type ScreenState } from './screen-state';
import { NOT_IN_REPERTOIRE, useBoardPlay, useScreenBoard } from './use-screen';
import type { RepertoireView } from './view';

/**
 * The screen as it opens: browsing, even a repertoire without variations, on
 * `variationId` when the graph has it, else on the variation list (R-275).
 */
const opened =
  (variationId: string | null) =>
  (graph: RepertoireGraph): ScreenState => ({
    ...initialState(graph, 0, variationId),
    mode: 'browse',
  });

/**
 * A view that only browses (no builder): the board goes to the moves the
 * variation has and refuses any other, saying `refusal` (a catalogue key). It
 * opens on `variationId`, if given and the graph has it.
 */
export function useBrowseView(
  graph: RepertoireGraph,
  side: Side,
  refusal: MessageKey = NOT_IN_REPERTOIRE,
  variationId: string | null = null,
): RepertoireView {
  const [state, dispatch] = useReducer(
    screenReducer,
    graph,
    opened(variationId),
  );
  const board = useScreenBoard(state, side);
  const play = useBoardPlay(state, dispatch, board, { refusal });
  return { state, dispatch, board, play };
}
