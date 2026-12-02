import { describe, expect, it } from 'vitest';
import { IDLE, runReducer } from './analysis-run';

const EVAL = { score: { kind: 'cp', cp: 10 } as const, best: ['e2e4'] };

describe('runReducer', () => {
  it('starts, collects evaluations in order and ends done', () => {
    let state = runReducer(IDLE, { type: 'start' });
    expect(state.status).toBe('running');
    state = runReducer(state, { type: 'evaluated', ply: 0, evaluation: EVAL });
    state = runReducer(state, { type: 'finished' });
    expect(state).toEqual({ status: 'done', evaluations: [EVAL] });
  });
  it('keeps what is done when stopped, and continues from there', () => {
    let state = runReducer(IDLE, { type: 'start' });
    state = runReducer(state, { type: 'evaluated', ply: 0, evaluation: EVAL });
    state = runReducer(state, { type: 'stop' });
    expect(state).toEqual({ status: 'stopped', evaluations: [EVAL] });
    state = runReducer(state, { type: 'start' });
    expect(state).toEqual({ status: 'running', evaluations: [EVAL] });
  });
  it('ignores an evaluation that arrives after a stop', () => {
    const stopped = runReducer(runReducer(IDLE, { type: 'start' }), {
      type: 'stop',
    });
    expect(
      runReducer(stopped, { type: 'evaluated', ply: 0, evaluation: EVAL }),
    ).toBe(stopped);
  });
  it('ignores an evaluation for a ply already evaluated', () => {
    let state = runReducer(IDLE, { type: 'start' });
    state = runReducer(state, { type: 'evaluated', ply: 0, evaluation: EVAL });
    expect(
      runReducer(state, { type: 'evaluated', ply: 0, evaluation: EVAL }),
    ).toBe(state);
    expect(
      runReducer(state, { type: 'evaluated', ply: 2, evaluation: EVAL }),
    ).toBe(state);
  });
  it('fails keeping what is done; unsupported keeps nothing', () => {
    let state = runReducer(IDLE, { type: 'start' });
    state = runReducer(state, { type: 'evaluated', ply: 0, evaluation: EVAL });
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
