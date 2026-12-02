'use client';

import {
  ENGINE_NODES_PER_POSITION,
  terminalScore,
  type PositionEvaluation,
} from '@mychess/chess';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import { IDLE, runReducer, type RunState } from './analysis-run';

async function evaluatePosition(
  engine: Engine,
  fen: string,
): Promise<PositionEvaluation> {
  const over = terminalScore(fen);
  if (over !== null) return { score: over, best: [] };
  const { score, pv } = await engine.evaluate(fen, ENGINE_NODES_PER_POSITION);
  return { score, best: pv };
}

/** The engine, or null where this browser cannot start one. */
function openEngine(open: () => Engine): Engine | null {
  try {
    return open();
  } catch {
    return null; // no WebAssembly or Worker: the panel says so (unsupported)
  }
}

/**
 * Runs the game's positions through an engine from where it stopped
 * (R-286). `open` makes the engine; the real one is `openStockfish`. A
 * position the game ends in is scored without it. One game per mount: the
 * page remounts per game id, so `fens` does not change under a run.
 */
export function useGameAnalysis(
  fens: readonly string[],
  open: () => Engine,
): { state: RunState; start: () => void; stop: () => void } {
  const [state, dispatch] = useReducer(runReducer, IDLE);
  const engine = useRef<Engine | null>(null);
  const evaluated = useRef(0);
  evaluated.current = state.evaluations.length;

  const walk = useCallback(
    async (current: Engine, from: number): Promise<void> => {
      try {
        for (const [offset, fen] of fens.slice(from).entries()) {
          const evaluation = await evaluatePosition(current, fen);
          if (engine.current !== current) return; // stopped or left
          dispatch({ type: 'evaluated', ply: from + offset, evaluation });
        }
        dispatch({ type: 'finished' });
      } catch {
        // A failed engine is a state the panel shows (Try again).
        if (engine.current === current) dispatch({ type: 'fail' });
      } finally {
        if (engine.current === current) engine.current = null;
        current.dispose(); // idempotent: Stop may have disposed it already
      }
    },
    [fens],
  );

  const stop = useCallback(() => {
    const current = engine.current;
    engine.current = null;
    current?.dispose();
    dispatch({ type: 'stop' });
  }, []);

  const start = useCallback(() => {
    if (engine.current !== null) stop();
    const current = openEngine(open);
    if (current === null) {
      dispatch({ type: 'unsupported' });
      return;
    }
    engine.current = current;
    dispatch({ type: 'start' });
    void walk(current, evaluated.current);
  }, [open, walk, stop]);

  useEffect(
    () => () => {
      engine.current?.dispose();
      engine.current = null;
    },
    [],
  );
  return { state, start, stop };
}
