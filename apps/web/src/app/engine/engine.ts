import type { Score } from '@mychess/chess';

/** A position's evaluation from White's side, with the engine's best line (UCI). */
export interface EngineEvaluation {
  readonly score: Score;
  readonly pv: readonly string[];
}

/** A chess engine the analysis can ask, one position at a time. */
export interface Engine {
  evaluate(fen: string, nodes: number): Promise<EngineEvaluation>;
  dispose(): void;
}
