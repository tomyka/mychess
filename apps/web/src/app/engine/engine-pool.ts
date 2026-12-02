import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  splitIntoParts,
  terminalScore,
  type PositionEvaluation,
} from '@mychess/chess';
import type { Engine } from './engine';

export interface PartsRequest {
  /** The game's positions, the start first. */
  readonly fens: readonly string[];
  /** Whether a ply is evaluated already: each part starts at its first one that is not. */
  readonly evaluated: (ply: number) => boolean;
  /** Opens one engine; throws where this browser cannot run one. */
  readonly open: () => Engine;
  /** Each evaluation as it comes, with its ply; never after Stop or a failure. */
  readonly onEvaluation: (ply: number, evaluation: PositionEvaluation) => void;
}

export interface PartsRun {
  /** Settles once every part is walked, or on Stop; rejects when a part's engine fails. */
  readonly done: Promise<void>;
  /** Disposes every engine: nothing is reported after it. */
  readonly stop: () => void;
}

interface Position {
  readonly ply: number;
  readonly fen: string;
}

interface Part {
  readonly engine: Engine;
  readonly positions: readonly Position[];
}

/** Each part's positions still to evaluate: from its first missing ply to its end. */
function positionsToRun(
  fens: readonly string[],
  evaluated: (ply: number) => boolean,
): Position[][] {
  return splitIntoParts(fens.length, ENGINE_PARTS)
    .map(({ start, end }) => {
      const part = fens
        .slice(start, end)
        .map((fen, i) => ({ ply: start + i, fen }));
      const first = part.findIndex(({ ply }) => !evaluated(ply));
      return first === -1 ? [] : part.slice(first);
    })
    .filter((part) => part.length > 0);
}

/**
 * The one place a game position is evaluated: one the game ends in is scored
 * without the engine (slice 1), any other by the engine, its best line cut
 * to BEST_LINE_MAX moves.
 */
async function evaluatePosition(
  engine: Engine,
  fen: string,
): Promise<PositionEvaluation> {
  const over = terminalScore(fen);
  if (over !== null) return { score: over, best: [] };
  const { score, best } = await engine.evaluate(fen, ENGINE_NODES_PER_POSITION);
  return { score, best: best.slice(0, BEST_LINE_MAX) };
}

/** One engine per part, or none: an engine that cannot open closes the others. */
function openParts(
  open: () => Engine,
  plan: readonly (readonly Position[])[],
): Part[] {
  const parts: Part[] = [];
  try {
    for (const positions of plan) parts.push({ engine: open(), positions });
  } catch (error) {
    for (const part of parts) part.engine.dispose();
    throw error; // the caller says this browser cannot analyse
  }
  return parts;
}

/**
 * Runs a game's positions through engines side by side (R-290): one engine
 * per fixed part (splitIntoParts, ENGINE_PARTS), each walking its part
 * forward at ENGINE_NODES_PER_POSITION. Every part has a new worker, so it
 * starts from an empty hash: an uninterrupted run is the same on every
 * device. Continue resumes each part at its first missing ply with a new
 * worker, so the rest of that part is searched from a fresh hash and can
 * differ from an uninterrupted run (the accepted trade-off, #473). A part's
 * failure fails the run and stops the other parts. A part's engine is
 * released as soon as its part is walked: on a phone each worker holds its
 * own engine's memory, and the parts rarely end together.
 */
export function runParts(request: PartsRequest): PartsRun {
  const { fens, onEvaluation } = request;
  const parts = openParts(
    request.open,
    positionsToRun(fens, request.evaluated),
  );
  const live = new Set(parts.map((part) => part.engine));
  const release = (engine: Engine): void => {
    if (live.delete(engine)) engine.dispose();
  };
  let ended = false;
  let stopped = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    for (const engine of [...live]) release(engine);
  };
  async function walk({ engine, positions }: Part): Promise<void> {
    for (const { ply, fen } of positions) {
      const evaluation = await evaluatePosition(engine, fen);
      if (ended) return;
      onEvaluation(ply, evaluation);
    }
    release(engine);
  }
  const done = Promise.all(parts.map(walk)).then(end, (error: unknown) => {
    const byStop = stopped;
    end();
    if (!byStop) throw error;
  });
  return {
    done,
    stop: () => {
      stopped = true;
      end();
    },
  };
}
