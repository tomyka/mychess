'use client';

import { chapterChildren, type NamedPositions } from '@mychess/chess';
import type { ActionDispatch, JSX } from 'react';
import { MoveEntry } from '../board/move-entry';
import { PromotionPicker } from '../board/promotion-picker';
import { BarPosition } from './bar-position';
import { NavButtons } from './nav-buttons';
import {
  currentKey,
  type ScreenAction,
  type ScreenState,
} from './screen-state';
import type { RepertoireView } from './view';

type Dispatch = ActionDispatch<[action: ScreenAction]>;

/**
 * The step buttons, with the typed-move field in Edit (behind Type on a
 * phone), or the promotion choice in their place.
 */
export function BoardRow({
  view: { state, dispatch, board, play },
  openings,
}: {
  readonly view: RepertoireView;
  /** The repertoire's named positions, from the server (R-263). */
  readonly openings: NamedPositions;
}): JSX.Element {
  if (play.promotion !== null)
    return (
      <PromotionPicker
        color={board.view.turnColor}
        onPick={play.pick}
        onCancel={play.cancel}
      />
    );
  // The chapter list has no line to step through and takes no move (R-275).
  const inChapter = state.view === 'chapter';
  const steps = inChapter ? <Steps state={state} dispatch={dispatch} /> : null;
  // R-240: the typed move is for building; browsing has the steps, after
  // where the board is on a desktop (R-263).
  if (state.mode !== 'build' || !inChapter)
    return (
      <div className="flex items-center justify-end gap-2">
        {state.chapterId === null || !inChapter ? null : (
          <BarPosition
            graph={state.graph}
            chapterId={state.chapterId}
            path={state.path}
            openings={openings}
          />
        )}
        {steps}
      </div>
    );
  return (
    <MoveEntry onTyped={play.onTyped} disabled={state.saving} oneRowAtLg>
      {steps}
    </MoveEntry>
  );
}

/** Start, back and forward along the current chapter. */
function Steps({
  state,
  dispatch,
}: {
  readonly state: ScreenState;
  readonly dispatch: Dispatch;
}): JSX.Element {
  const key = currentKey(state);
  const canForward =
    key !== null &&
    state.chapterId !== null &&
    chapterChildren(state.graph)(state.chapterId)(key).length > 0;
  return (
    <NavButtons
      atRoot={state.path.length === 0}
      atEnd={!canForward}
      onStart={() => {
        dispatch({ type: 'goto', path: [] });
      }}
      onBack={() => {
        dispatch({ type: 'back' });
      }}
      onForward={() => {
        dispatch({ type: 'forward' });
      }}
    />
  );
}
