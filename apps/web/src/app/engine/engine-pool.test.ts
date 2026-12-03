import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  gamePositions,
  type PositionEvaluation,
} from '@mychess/chess';
import { describe, expect, it, vi } from 'vitest';
import type { Engine } from './engine';
import { runQueue, type QueueRequest } from './engine-pool';

// Eight positions, four engines (R-290, R-297).
const FENS = gamePositions(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']).map(
  (p) => p.fen,
);
const CP: PositionEvaluation = {
  score: { kind: 'cp', cp: 10 },
  best: ['g1f3'],
};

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
function testEngine(
  instant = false,
  reply: PositionEvaluation = CP,
): TestEngine {
  const asked: string[] = [];
  const budgets: number[] = [];
  const open: {
    resolve: (evaluation: PositionEvaluation) => void;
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
    focus = () => 0,
  }: {
    fens?: readonly string[];
    evaluated?: (ply: number) => boolean;
    focus?: () => number;
  } = {},
): { readonly request: QueueRequest; readonly reported: Reported[] } {
  const reported: Reported[] = [];
  return {
    reported,
    request: {
      fens,
      open,
      evaluated,
      focus,
      onEvaluation: (ply, evaluation) => {
        reported.push({ ply, evaluation });
      },
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const askedFens = (engines: TestEngine[]): string[][] =>
  engines.map((e) => e.asked);

describe('runQueue (R-290, R-297)', () => {
  it('opens four engines that start on the positions nearest the focus', () => {
    const { open, opened } = opener(() => testEngine());
    runQueue(requestFor(open, { focus: () => 3 }).request);
    expect(askedFens(opened)).toEqual([
      [FENS[3]],
      [FENS[4]],
      [FENS[2]],
      [FENS[5]],
    ]);
  });

  it('opens no more engines than there are positions to take', () => {
    const { open, opened } = opener(() => testEngine());
    runQueue(requestFor(open, { evaluated: (ply) => ply > 1 }).request);
    expect(askedFens(opened)).toEqual([[FENS[0]], [FENS[1]]]);
  });

  it('takes the next position nearest where the focus is by then', async () => {
    let focus = 0;
    const { open, opened } = opener(() => testEngine());
    runQueue(requestFor(open, { focus: () => focus }).request);
    focus = 7;
    opened[0]?.answer();
    await flush();
    expect(opened[0]?.asked).toEqual([FENS[0], FENS[7]]);
    opened[1]?.answer();
    await flush();
    expect(opened[1]?.asked).toEqual([FENS[1], FENS[6]]);
  });

  it('evaluates every position once at the fixed budget and releases the engines', async () => {
    const { open, opened } = opener();
    const { request, reported } = requestFor(open);
    await runQueue(request).done;
    expect(opened.flatMap((e) => e.asked).toSorted()).toEqual(
      [...FENS].toSorted(),
    );
    expect(opened.flatMap((e) => e.budgets)).toEqual(
      Array.from({ length: 8 }, () => ENGINE_NODES_PER_POSITION),
    );
    expect(reported.map((r) => r.ply).toSorted((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(reported[0]?.evaluation).toEqual(CP);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('reports each evaluation with its ply as it comes, whichever engine is first', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    runQueue(request);
    opened[3]?.answer();
    await flush();
    opened[0]?.answer();
    await flush();
    expect(reported.map((r) => r.ply)).toEqual([3, 0]);
  });

  it('releases an engine at once when nothing is left to take', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request } = requestFor(open, { evaluated: (ply) => ply > 1 });
    const run = runQueue(request);
    opened[0]?.answer();
    await flush();
    expect(opened.map((e) => e.disposed())).toEqual([true, false]);
    opened[1]?.answer();
    await run.done;
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('on Stop disposes every engine, reports nothing more and settles', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runQueue(request);
    run.stop();
    await expect(run.done).resolves.toBeUndefined();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('skips positions already evaluated', async () => {
    const known = new Set([0, 2, 3, 4]);
    const { open, opened } = opener();
    const { request } = requestFor(open, {
      evaluated: (ply) => known.has(ply),
    });
    await runQueue(request).done;
    expect(opened.flatMap((e) => e.asked).toSorted()).toEqual(
      [FENS[1], FENS[5], FENS[6], FENS[7]].toSorted(),
    );
  });

  it(`keeps the first ${String(BEST_LINE_MAX)} moves of a longer line`, async () => {
    const long = Array.from({ length: 60 }, (_, i) =>
      i % 2 === 0 ? 'g1f3' : 'g8f6',
    );
    const { open } = opener(() =>
      testEngine(true, { score: CP.score, best: long }),
    );
    const { request, reported } = requestFor(open);
    await runQueue(request).done;
    expect(reported[0]?.evaluation.best).toEqual(long.slice(0, BEST_LINE_MAX));
  });

  it('scores a position the game ends in without the engine', async () => {
    const mate = gamePositions(['f3', 'e5', 'g4', 'Qh4#']).map((p) => p.fen);
    const { open, opened } = opener();
    const { request, reported } = requestFor(open, { fens: mate });
    await runQueue(request).done;
    expect(opened.flatMap((e) => e.asked)).not.toContain(mate[4]);
    expect(reported.find((r) => r.ply === 4)?.evaluation).toEqual({
      score: { kind: 'won', winner: 'black' },
      best: [],
    });
  });

  it('fails when one engine fails, stopping the others, which report nothing more', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runQueue(request);
    opened[1]?.fail();
    await expect(run.done).rejects.toThrow('engine failed');
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('opens no engine when every position is evaluated', async () => {
    const open = vi.fn<() => Engine>();
    await runQueue(requestFor(open, { evaluated: () => true }).request).done;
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
    expect(() => runQueue(requestFor(open).request)).toThrow('no Worker');
    expect(first.disposed()).toBe(true);
  });
});
