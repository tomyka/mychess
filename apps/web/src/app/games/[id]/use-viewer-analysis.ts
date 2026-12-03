'use client';

import {
  analyseGame,
  checkSavedAnalysisCount,
  type GameAnalysis,
  type GamePosition,
  type PositionEvaluation,
  type Score,
} from '@mychess/chess';
import { useEffect, useMemo, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import {
  analysedRun,
  completeEvaluations,
  IDLE,
  type RunState,
} from './analysis-run';
import type { MoveMark } from './game-moves';
import { useEngineSwitch } from './use-engine-switch';
import { useGameAnalysis } from './use-game-analysis';

export interface ViewerAnalysis {
  readonly run: RunState;
  readonly start: () => void;
  readonly stop: () => void;
  readonly analysis: GameAnalysis;
  /** Positions evaluated so far, the start included; a gap is not counted. */
  readonly evaluated: number;
  readonly scores: readonly (Score | undefined)[];
  readonly marks: readonly (MoveMark | undefined)[];
}

/**
 * The game's analysis run (R-286) and what it says so far, per move,
 * nearest `ply` (the move on screen) first (R-297). A saved analysis
 * (R-289) starts the run done.
 */
export function useViewerAnalysis(
  positions: readonly GamePosition[],
  openEngine: () => Engine,
  saved: readonly PositionEvaluation[] | null,
  ply: number,
): ViewerAnalysis {
  const fens = useMemo(() => positions.map((p) => p.fen), [positions]);
  const { state, start, stop } = useGameAnalysis(
    fens,
    openEngine,
    ply,
    saved === null ? IDLE : analysedRun(saved),
  );
  const analysis = useMemo(
    () => analyseGame(fens, state.evaluations),
    [fens, state.evaluations],
  );
  const scores = useMemo(() => analysis.moves.map((m) => m?.score), [analysis]);
  const evaluated = scores.filter((s) => s !== undefined).length;
  const marks = useMemo(
    () =>
      analysis.moves.map((m, i) =>
        i === 0 || m === undefined
          ? undefined
          : { score: m.score, label: m.label },
      ),
    [analysis],
  );
  return { run: state, start, stop, analysis, evaluated, scores, marks };
}

/**
 * The engine switch (R-299): on starts the run, or continues a stopped
 * one; off stops it and keeps what it found. A saved analysis never runs. A
 * failed run is started again by Try again, not by the switch. The choice
 * is remembered on the device.
 */
export function useEngineRun(
  viewer: ViewerAnalysis,
  saved: boolean,
): { readonly on: boolean; readonly setOn: (on: boolean) => void } {
  const [on, setOn] = useEngineSwitch();
  const { run, start, stop } = viewer;
  useEffect(() => {
    if (saved) return;
    if (on && (run.status === 'idle' || run.status === 'stopped')) start();
    if (!on && run.status === 'running') stop();
  }, [saved, on, run.status, start, stop]);
  return { on, setOn };
}

/**
 * What of a run to save: its evaluations once it is done with one per
 * position, for a game short enough to be saved (R-292); else null.
 */
function savable(
  run: RunState,
  positionCount: number,
): readonly PositionEvaluation[] | null {
  const evaluations = completeEvaluations(run, positionCount);
  if (evaluations === null) return null;
  return checkSavedAnalysisCount(positionCount, evaluations.length).ok
    ? evaluations
    : null;
}

/** Sends the analysis of the game `id` to be saved; its answer is not read. */
export type SaveAnalysis = (
  id: string,
  evaluations: readonly PositionEvaluation[],
) => Promise<unknown>;

/**
 * Sends a finished analysis of the game `id` to be saved, once (R-289,
 * R-291); one shown from the save is never sent again: a run that is done
 * on the first render came from the save. A
 * refused or failed save leaves the analysis on screen, unsaved: the
 * Player loses only the saving, so nothing is said and nothing is retried
 * (R-293).
 */
export function useSaveWhenDone(
  id: string,
  run: RunState,
  positionCount: number,
  save: SaveAnalysis,
): void {
  const sent = useRef(run.status === 'done');
  useEffect(() => {
    if (sent.current) return;
    const evaluations = savable(run, positionCount);
    if (evaluations === null) return;
    sent.current = true;
    void save(id, evaluations).catch(() => undefined); // a lost save is not news: see above
  }, [id, run, positionCount, save]);
}
