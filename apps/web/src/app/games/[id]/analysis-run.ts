import type { PositionEvaluation } from '@mychess/chess';

export type RunStatus =
  'idle' | 'running' | 'stopped' | 'failed' | 'done' | 'unsupported';

export interface RunState {
  readonly status: RunStatus;
  /** By ply; undefined where the engine has not answered yet (R-290). */
  readonly evaluations: readonly (PositionEvaluation | undefined)[];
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

/** A finished run of a saved analysis (R-289): shown as is, never run again. */
export const analysedRun = (
  evaluations: readonly PositionEvaluation[],
): RunState => ({ status: 'done', evaluations });

const isEmptyPly = (state: RunState, ply: number): boolean =>
  Number.isInteger(ply) && ply >= 0 && state.evaluations[ply] === undefined;

/** The evaluations with `evaluation` at `ply`, dense: a gap is undefined, never a hole. */
const withEvaluation = (
  evaluations: RunState['evaluations'],
  ply: number,
  evaluation: PositionEvaluation,
): (PositionEvaluation | undefined)[] =>
  Array.from({ length: Math.max(evaluations.length, ply + 1) }, (_, i) =>
    i === ply ? evaluation : evaluations[i],
  );

/** The analysis run (R-286): what is evaluated so far, and where it stands. */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return { ...state, status: 'running' };
    case 'evaluated':
      // An empty ply only: a stale or repeated answer never replaces one.
      return state.status === 'running' && isEmptyPly(state, action.ply)
        ? {
            ...state,
            evaluations: withEvaluation(
              state.evaluations,
              action.ply,
              action.evaluation,
            ),
          }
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

/**
 * The evaluations of a finished run with one per position of a game of
 * `positionCount` positions, by ply: what is saved (R-291). Null for any other run.
 */
export function completeEvaluations(
  state: RunState,
  positionCount: number,
): readonly PositionEvaluation[] | null {
  const known = state.evaluations.filter(
    (e): e is PositionEvaluation => e !== undefined,
  );
  return state.status === 'done' && known.length === positionCount
    ? known
    : null;
}
