import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  gamePositions,
  type PositionEvaluation,
} from '@mychess/chess';
import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvaluation } from './engine';
import { runParts, type PartsRequest } from './engine-pool';

// Eight positions: four parts of two (R-290).
const FENS = gamePositions(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']).map(
  (p) => p.fen,
);
const CP: EngineEvaluation = { score: { kind: 'cp', cp: 10 }, pv: ['g1f3'] };

interface TestEngine extends Engine {
  readonly asked: string[];
  readonly budgets: number[];
  readonly disposed: () => boolean;
  /** Answers the oldest open question; `fail` rejects it. */
  readonly answer: () => void;
  readonly fail: () => void;
}

/**
 * An engine whose answers wait for `answer`, or come at once when
 * `instant`; dispose rejects what is open, as the real one does.
 */
function testEngine(instant = false, reply: EngineEvaluation = CP): TestEngine {
  const asked: string[] = [];
  const budgets: number[] = [];
  const open: {
    resolve: (evaluation: EngineEvaluation) => void;
    reject: (reason: Error) => void;
  }[] = [];
  let disposed = false;
  return {
    asked,
    budgets,
    disposed: () => disposed,
    answer: () => {
      open.shift()?.resolve(reply);
    },
    fail: () => {
      open.shift()?.reject(new Error('engine failed'));
    },
    evaluate: (fen, nodes) => {
      asked.push(fen);
      budgets.push(nodes);
      if (instant) return Promise.resolve(reply);
      return new Promise((resolve, reject) => {
        open.push({ resolve, reject });
      });
    },
    dispose: () => {
      disposed = true;
      for (const pending of open.splice(0))
        pending.reject(new Error('engine disposed'));
    },
  };
}

/** Opens engines made by `make`, keeping each in order. */
function opener(make: () => TestEngine = () => testEngine(true)): {
  readonly open: () => Engine;
  readonly opened: TestEngine[];
} {
  const opened: TestEngine[] = [];
  return {
    opened,
    open: () => {
      const engine = make();
      opened.push(engine);
      return engine;
    },
  };
}

interface Reported {
  readonly ply: number;
  readonly evaluation: PositionEvaluation;
}

function requestFor(
  open: () => Engine,
  {
    fens = FENS,
    evaluated = () => false,
  }: {
    fens?: readonly string[];
    evaluated?: (ply: number) => boolean;
  } = {},
): { readonly request: PartsRequest; readonly reported: Reported[] } {
  const reported: Reported[] = [];
  return {
    reported,
    request: {
      fens,
      open,
      evaluated,
      onEvaluation: (ply, evaluation) => {
        reported.push({ ply, evaluation });
      },
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('runParts (R-290)', () => {
  it('opens one engine per part and starts the four parts at once', () => {
    const { open, opened } = opener(() => testEngine());
    runParts(requestFor(open).request);
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[0]],
      [FENS[2]],
      [FENS[4]],
      [FENS[6]],
    ]);
  });

  it('walks each part forward at the fixed budget, reports every ply and releases the engines', async () => {
    const { open, opened } = opener();
    const { request, reported } = requestFor(open);
    await runParts(request).done;
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[0], FENS[1]],
      [FENS[2], FENS[3]],
      [FENS[4], FENS[5]],
      [FENS[6], FENS[7]],
    ]);
    expect(opened.flatMap((e) => e.budgets)).toEqual(
      Array.from({ length: 8 }, () => ENGINE_NODES_PER_POSITION),
    );
    expect(reported.map((r) => r.ply).toSorted((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(reported[0]?.evaluation).toEqual({ score: CP.score, best: CP.pv });
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('reports each evaluation with its ply as it comes, whichever part is first', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    runParts(request);
    opened[3]?.answer();
    await flush();
    opened[0]?.answer();
    await flush();
    expect(reported.map((r) => r.ply)).toEqual([6, 0]);
  });

  it('releases the engine of a walked part at once, before the slowest part ends', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    opened[0]?.answer();
    await flush();
    opened[0]?.answer();
    await flush();
    expect(reported.map((r) => r.ply)).toEqual([0, 1]);
    expect(opened.map((e) => e.disposed())).toEqual([
      true,
      false,
      false,
      false,
    ]);
    for (const engine of opened.slice(1)) {
      engine.answer();
      await flush();
      engine.answer();
      await flush();
    }
    await run.done;
    expect(reported).toHaveLength(8);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('on Stop after a part is walked disposes the others and settles', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    opened[0]?.answer();
    await flush();
    opened[0]?.answer();
    await flush();
    run.stop();
    await expect(run.done).resolves.toBeUndefined();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported.map((r) => r.ply)).toEqual([0, 1]);
  });

  it(`keeps the first ${String(BEST_LINE_MAX)} moves of a longer line`, async () => {
    const long = Array.from({ length: 60 }, (_, i) =>
      i % 2 === 0 ? 'g1f3' : 'g8f6',
    );
    const { open } = opener(() =>
      testEngine(true, { score: CP.score, pv: long }),
    );
    const { request, reported } = requestFor(open);
    await runParts(request).done;
    expect(reported[0]?.evaluation.best).toEqual(long.slice(0, BEST_LINE_MAX));
  });

  it('scores a position the game ends in without the engine', async () => {
    const mate = gamePositions(['f3', 'e5', 'g4', 'Qh4#']).map((p) => p.fen);
    const { open, opened } = opener();
    const { request, reported } = requestFor(open, { fens: mate });
    await runParts(request).done;
    expect(opened.flatMap((e) => e.asked)).not.toContain(mate[4]);
    expect(reported.find((r) => r.ply === 4)?.evaluation).toEqual({
      score: { kind: 'won', winner: 'black' },
      best: [],
    });
  });

  it('on Stop disposes every engine, reports nothing more and settles', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    run.stop();
    await expect(run.done).resolves.toBeUndefined();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('resumes each part at its first missing ply; a finished part opens no engine', async () => {
    const known = new Set([0, 2, 3, 4]);
    const { open, opened } = opener();
    const { request } = requestFor(open, {
      evaluated: (ply) => known.has(ply),
    });
    await runParts(request).done;
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[1]],
      [FENS[5]],
      [FENS[6], FENS[7]],
    ]);
  });

  it('fails when one part fails, stopping the others, which report nothing more', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    opened[1]?.fail();
    await expect(run.done).rejects.toThrow('engine failed');
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('opens no engine when every position is evaluated', async () => {
    const open = vi.fn<() => Engine>();
    await runParts(requestFor(open, { evaluated: () => true }).request).done;
    expect(open).not.toHaveBeenCalled();
  });

  it('throws, leaving no engine open, when one cannot be opened', () => {
    const first = testEngine();
    let opened = 0;
    const open = (): Engine => {
      opened += 1;
      if (opened === 1) return first;
      throw new Error('no Worker');
    };
    expect(() => runParts(requestFor(open).request)).toThrow('no Worker');
    expect(first.disposed()).toBe(true);
  });
});
