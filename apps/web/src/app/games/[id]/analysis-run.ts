import type { PositionEvaluation } from '@mychess/chess';

export type RunStatus =
  'idle' | 'running' | 'stopped' | 'failed' | 'done' | 'unsupported';

export interface RunState {
  readonly status: RunStatus;
  readonly evaluations: readonly PositionEvaluation[];
}

export type RunAction =
  | { readonly type: 'start' }
  | {
      readonly type: 'evaluated';
      readonly ply: number;
      readonly evaluation: PositionEvaluation;
    }
  | { readonly type: 'finished' }
  | { readonly type: 'stop' }
  | { readonly type: 'fail' }
  | { readonly type: 'unsupported' };

export const IDLE: RunState = { status: 'idle', evaluations: [] };

/** The analysis run (R-286): what is evaluated so far, and where it stands. */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return { ...state, status: 'running' };
    case 'evaluated':
      // The next ply only: a stale or repeated answer never duplicates one.
      return state.status === 'running' &&
        action.ply === state.evaluations.length
        ? { ...state, evaluations: [...state.evaluations, action.evaluation] }
        : state;
    case 'finished':
      return state.status === 'running' ? { ...state, status: 'done' } : state;
    case 'stop':
      return { ...state, status: 'stopped' };
    case 'fail':
      return { ...state, status: 'failed' };
    case 'unsupported':
      return { status: 'unsupported', evaluations: [] };
  }
}
