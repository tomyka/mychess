'use client';

import { variationChildren } from '@mychess/chess';
import type { ActionDispatch, JSX } from 'react';
import { MoveEntry } from '../board/move-entry';
import { PromotionPicker } from '../board/promotion-picker';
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
 * phone), or the promotion choice in their place: an open variation's (the
 * shell gives the variation list no board row, R-275).
 */
export function BoardRow({
  view: { state, dispatch, board, play },
}: {
  readonly view: RepertoireView;
}): JSX.Element {
  if (play.promotion !== null)
    return (
      <PromotionPicker
        color={board.view.turnColor}
        onPick={play.pick}
        onCancel={play.cancel}
      />
    );
  const steps = <Steps state={state} dispatch={dispatch} />;
  // R-240: the typed move is for building; browsing has the steps alone,
  // at the bar's end beside Learn variation on a desktop (R-275).
  if (state.mode !== 'build')
    return <div className="flex items-center justify-end gap-2">{steps}</div>;
  return (
    <MoveEntry onTyped={play.onTyped} disabled={state.saving} oneRowAtLg>
      {steps}
    </MoveEntry>
  );
}

/** Start, back and forward along the current variation. */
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
    state.variationId !== null &&
    variationChildren(state.graph)(state.variationId)(key).length > 0;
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
