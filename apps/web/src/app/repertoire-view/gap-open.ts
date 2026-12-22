// "Add a line" at a gap from the player's games (R-323): the builder opens
// at the gap's position, in the first variation whose line reaches it,
// with the opponent move played, so the player adds their answer there.
// Nothing else is filled in. Internal to the builder
// (use-repertoire-builder.tsx).
import type { LineTo } from '@mychess/chess';
import type { ActionDispatch } from 'react';
import { childBySan } from './board-play';
import type { Edit } from './builder-edit';
import { addMove } from './builder-edits';
import {
  editsBlocked,
  type ScreenAction,
  type ScreenState,
} from './screen-state';

/** A gap the builder opens at: its position and the opponent move. */
export interface GapTarget {
  readonly fromKey: string;
  readonly san: string;
}

type Dispatch = ActionDispatch<[action: ScreenAction]>;

/**
 * Opens the builder at `gap`, given the line to its position (`lines`,
 * chess `gapLines`), and plays the opponent move: to it when the variation
 * already has it, else added as the board adds a move. Nothing happens
 * where no line reaches the position (edited away since the page loaded);
 * while an edit is saving, it only opens.
 */
export function gapOpener(
  state: ScreenState,
  dispatch: Dispatch,
  edit: Edit,
  lines: (fromKey: string) => LineTo | null,
): (gap: GapTarget) => void {
  return (gap) => {
    const line = lines(gap.fromKey);
    if (line === null) return;
    const { variationId, moves } = line;
    dispatch({ type: 'variation', variationId });
    dispatch({ type: 'goto', path: moves });
    dispatch({ type: 'mode', mode: 'build' });
    const held = childBySan(state.graph, variationId, gap.fromKey, gap.san);
    if (held !== undefined) dispatch({ type: 'goto', path: [...moves, held] });
    else if (!editsBlocked(state))
      addMove(
        { ...state, variationId, path: moves },
        edit,
        gap.fromKey,
      )(gap.san);
  };
}
