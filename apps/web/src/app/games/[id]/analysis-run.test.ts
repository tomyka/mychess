import type { PositionEvaluation } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import {
  analysedRun,
  completeEvaluations,
  IDLE,
  runReducer,
  type RunState,
} from './analysis-run';

const EVAL: PositionEvaluation = {
  score: { kind: 'cp', cp: 10 },
  best: ['e2e4'],
};
const OTHER: PositionEvaluation = {
  score: { kind: 'cp', cp: -5 },
  best: ['e7e5'],
};

const running = (): RunState => runReducer(IDLE, { type: 'start' });
const evaluated = (
  state: RunState,
  ply: number,
  evaluation: PositionEvaluation = EVAL,
): RunState => runReducer(state, { type: 'evaluated', ply, evaluation });

describe('runReducer', () => {
  it('starts, collects evaluations and ends done', () => {
    const state = runReducer(evaluated(running(), 0), { type: 'finished' });
    expect(state).toEqual({ status: 'done', evaluations: [EVAL] });
  });

  it('keeps evaluations by ply, in the order they come, with gaps (R-290)', () => {
    const state = evaluated(evaluated(running(), 2), 0, OTHER);
    expect(state.evaluations).toEqual([OTHER, undefined, EVAL]);
    expect(1 in state.evaluations).toBe(true);
  });

  it('accepts an evaluation only for a ply still empty', () => {
    const state = evaluated(running(), 1);
    expect(evaluated(state, 1, OTHER)).toBe(state);
    expect(evaluated(state, -1)).toBe(state);
    expect(evaluated(state, 0.5)).toBe(state);
  });

  it('keeps what is done when stopped, and continues from there', () => {
    let state = runReducer(evaluated(running(), 0), { type: 'stop' });
    expect(state).toEqual({ status: 'stopped', evaluations: [EVAL] });
    state = runReducer(state, { type: 'start' });
    expect(state).toEqual({ status: 'running', evaluations: [EVAL] });
  });

  it('ignores an evaluation that arrives after a stop', () => {
    const stopped = runReducer(running(), { type: 'stop' });
    expect(evaluated(stopped, 0)).toBe(stopped);
  });

  it('fails keeping what is done; unsupported keeps nothing', () => {
    const state = evaluated(running(), 0);
    expect(runReducer(state, { type: 'fail' })).toEqual({
      status: 'failed',
      evaluations: [EVAL],
    });
    expect(runReducer(IDLE, { type: 'unsupported' })).toEqual({
      status: 'unsupported',
      evaluations: [],
    });
  });
});

describe('analysedRun', () => {
  it('is a finished run of a saved analysis (R-289)', () => {
    expect(analysedRun([EVAL, OTHER])).toEqual({
      status: 'done',
      evaluations: [EVAL, OTHER],
    });
  });
});

describe('completeEvaluations', () => {
  it('is every evaluation, by ply, of a finished run', () => {
    const done = runReducer(evaluated(evaluated(running(), 1, OTHER), 0), {
      type: 'finished',
    });
    expect(completeEvaluations(done, 2)).toEqual([EVAL, OTHER]);
  });

  it('is null for a run that is not finished or has a gap', () => {
    const full = evaluated(evaluated(running(), 1, OTHER), 0);
    expect(completeEvaluations(full, 2)).toBeNull();
    const gap = runReducer(evaluated(running(), 1), { type: 'finished' });
    expect(completeEvaluations(gap, 2)).toBeNull();
    expect(completeEvaluations(analysedRun([EVAL]), 2)).toBeNull();
  });
});
