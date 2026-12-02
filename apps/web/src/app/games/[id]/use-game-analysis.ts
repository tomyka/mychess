'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import { runParts, type PartsRun } from '../../engine/engine-pool';
import { IDLE, runReducer, type RunState } from './analysis-run';

/**
 * Runs the game's positions through engines side by side (R-286, R-290),
 * each part from its first position not evaluated yet. `open` makes one
 * engine; the real one is `openStockfish`. `initial` is where the run
 * starts: a saved analysis starts done (R-289). One game per mount: the
 * page remounts per game id, so `fens` does not change under a run.
 */
export function useGameAnalysis(
  fens: readonly string[],
  open: () => Engine,
  initial: RunState = IDLE,
): { state: RunState; start: () => void; stop: () => void } {
  const [state, dispatch] = useReducer(runReducer, initial);
  const current = useRef<PartsRun | null>(null);
  const evaluations = useRef(state.evaluations);
  evaluations.current = state.evaluations;

  const stop = useCallback(() => {
    const run = current.current;
    current.current = null;
    run?.stop();
    dispatch({ type: 'stop' });
  }, []);

  const start = useCallback(() => {
    if (current.current !== null) stop();
    const known = evaluations.current;
    let run: PartsRun;
    try {
      run = runParts({
        fens,
        open,
        evaluated: (ply) => known[ply] !== undefined,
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
  }, [fens, open, stop]);

  useEffect(
    () => () => {
      current.current?.stop();
      current.current = null;
    },
    [],
  );
  return { state, start, stop };
}
