import type { PositionEvaluation } from '@mychess/chess';

/** A chess engine the analysis can ask, one position at a time. */
export interface Engine {
  /** The position's evaluation from White's side, with the engine's best line. */
  evaluate(fen: string, nodes: number): Promise<PositionEvaluation>;
  dispose(): void;
}
