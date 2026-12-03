import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  terminalScore,
  visitOrder,
  type PositionEvaluation,
} from '@mychess/chess';
import type { Engine } from './engine';

export interface QueueRequest {
  /** The game's positions, the start first. */
  readonly fens: readonly string[];
  /** Whether a ply is evaluated already: it is never taken again. */
  readonly evaluated: (ply: number) => boolean;
  /** The ply on screen now; read each time a worker takes its next position. */
  readonly focus: () => number;
  /** Opens one engine; throws where this browser cannot run one. */
  readonly open: () => Engine;
  /** Each evaluation as it comes, with its ply; never after Stop or a failure. */
  readonly onEvaluation: (ply: number, evaluation: PositionEvaluation) => void;
}

export interface QueueRun {
  /** Settles once every position is evaluated, or on Stop; rejects when an engine fails. */
  readonly done: Promise<void>;
  /** Disposes every engine: nothing is reported after it. */
  readonly stop: () => void;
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

/** `count` engines, or none: an engine that cannot open closes the others. */
function openEngines(open: () => Engine, count: number): Engine[] {
  const engines: Engine[] = [];
  try {
    for (let i = 0; i < count; i++) engines.push(open());
  } catch (error) {
    for (const engine of engines) engine.dispose();
    throw error; // the caller says this browser cannot analyse
  }
  return engines;
}

/**
 * Runs a game's positions through ENGINE_PARTS engines side by side
 * (R-290, amended by R-297): each engine takes, one at a time, the position
 * not yet taken nearest `focus()`, so the one on screen is answered first
 * and the rest follow outward as the Player steps. The engine starts every
 * search from a clean hash, so a position's result does not depend on which
 * engine took it or when. An engine is released when nothing is left to
 * take: on a phone each worker holds its own engine's memory. An engine's
 * failure fails the run and stops the others.
 */
export function runQueue(request: QueueRequest): QueueRun {
  const { fens, onEvaluation } = request;
  const taken = new Set<number>();
  const untaken = (ply: number): boolean =>
    request.evaluated(ply) || taken.has(ply);
  const next = (): number | undefined =>
    visitOrder(fens.length, request.focus(), untaken)[0];
  const pending = visitOrder(fens.length, 0, untaken).length;
  const engines = openEngines(request.open, Math.min(ENGINE_PARTS, pending));
  const live = new Set(engines);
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
  async function work(engine: Engine): Promise<void> {
    for (let ply = next(); ply !== undefined; ply = next()) {
      taken.add(ply);
      const fen = fens[ply] ?? '';
      const evaluation = await evaluatePosition(engine, fen);
      if (ended) return;
      onEvaluation(ply, evaluation);
    }
    release(engine);
  }
  const done = Promise.all(engines.map(work)).then(end, (error: unknown) => {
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
