'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import { runQueue, type QueueRun } from '../../engine/engine-pool';
import { IDLE, runReducer, type RunState } from './analysis-run';

/**
 * Runs the game's positions through engines side by side (R-286, R-290,
 * R-297), nearest `focus` (the ply on screen) first, skipping the ones
 * already evaluated. `open` makes one
 * engine; the real one is `openStockfish`. `initial` is where the run
 * starts: a saved analysis starts done (R-289). One game per mount: the
 * page remounts per game id, so `fens` does not change under a run.
 */
export function useGameAnalysis(
  fens: readonly string[],
  open: () => Engine,
  focus = 0,
  initial: RunState = IDLE,
): { state: RunState; start: () => void; stop: () => void } {
  const [state, dispatch] = useReducer(runReducer, initial);
  const current = useRef<QueueRun | null>(null);
  const known = state.evaluations;
  const focused = useRef(focus);
  focused.current = focus; // read by the run as each engine takes its next position

  const stop = useCallback(() => {
    const run = current.current;
    current.current = null;
    run?.stop();
    dispatch({ type: 'stop' });
  }, []);

  const start = useCallback(() => {
    if (current.current !== null) stop();
    let run: QueueRun;
    try {
      run = runQueue({
        fens,
        open,
        evaluated: (ply) => known[ply] !== undefined,
        focus: () => focused.current,
        onEvaluation: (ply, evaluation) => {
          dispatch({ type: 'evaluated', ply, evaluation });
        },
      });
    } catch {
      dispatch({ type: 'unsupported' }); // no WebAssembly or Worker: the panel says so
      return;
    }
    current.current = run;
    dispatch({ type: 'start' });
    // Only the run still current may end the state: a stopped one's end is old news.
    const settle = (action: 'finished' | 'fail') => () => {
      if (current.current !== run) return;
      current.current = null;
      dispatch({ type: action });
    };
    void run.done.then(settle('finished'), settle('fail'));
  }, [fens, open, stop, known]);

  useEffect(
    () => () => {
      current.current?.stop();
      current.current = null;
    },
    [],
  );
  return { state, start, stop };
}
