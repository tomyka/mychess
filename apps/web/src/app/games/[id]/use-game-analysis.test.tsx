import { gamePositions, type PositionEvaluation } from '@mychess/chess';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvaluation } from '../../engine/engine';
import { analysedRun } from './analysis-run';
import { useGameAnalysis } from './use-game-analysis';

// Three positions: three parts of one position, each with its own engine.
const FENS = gamePositions(['e4', 'e5']).map((p) => p.fen);
const CP: EngineEvaluation = { score: { kind: 'cp', cp: 10 }, pv: ['g1f3'] };

interface TestEngine extends Engine {
  readonly asked: string[];
  readonly disposed: () => boolean;
  /** Answers the oldest open question; `fail` rejects it. */
  readonly answer: () => void;
  readonly fail: () => void;
}

/** Answers wait for `answer` (or come at once when `instant`); dispose rejects what is open. */
function testEngine(instant = false): TestEngine {
  const asked: string[] = [];
  const open: {
    resolve: (evaluation: EngineEvaluation) => void;
    reject: (reason: Error) => void;
  }[] = [];
  let disposed = false;
  return {
    asked,
    disposed: () => disposed,
    answer: () => {
      open.shift()?.resolve(CP);
    },
    fail: () => {
      open.shift()?.reject(new Error('engine failed'));
    },
    evaluate: (fen) => {
      asked.push(fen);
      if (instant) return Promise.resolve(CP);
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

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const counted = (
  evaluations: readonly (PositionEvaluation | undefined)[],
): number => evaluations.filter((e) => e !== undefined).length;

describe('useGameAnalysis', () => {
  it('evaluates every position, one engine per part, ends done and releases every engine', async () => {
    const { open, opened } = opener();
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(opened.map((e) => e.asked)).toEqual(FENS.map((fen) => [fen]));
    expect(counted(result.current.state.evaluations)).toBe(FENS.length);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('stops every engine on Stop', () => {
    const { open, opened } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
      result.current.stop();
    });
    expect(result.current.state.status).toBe('stopped');
    expect(opened).toHaveLength(3);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('stops every engine when the page goes, and asks nothing more', async () => {
    const { open, opened } = opener(() => testEngine());
    const { result, unmount } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    unmount();
    await flush();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(opened.flatMap((e) => e.asked)).toHaveLength(3);
  });

  it('stays stopped when Stop rejects the searches in flight', async () => {
    const { open } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    expect(result.current.state).toEqual({
      status: 'stopped',
      evaluations: [],
    });
  });

  it('continues after Stop from each part’s first missing ply, asking no position twice', async () => {
    const first = opener(() => testEngine());
    const second = opener();
    let open = first.open;
    const { result } = renderHook(() => useGameAnalysis(FENS, () => open()));
    act(() => {
      result.current.start();
    });
    act(() => {
      first.opened[0]?.answer();
    });
    await waitFor(() => {
      expect(counted(result.current.state.evaluations)).toBe(1);
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    open = second.open;
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(second.opened.map((e) => e.asked)).toEqual([[FENS[1]], [FENS[2]]]);
    expect(counted(result.current.state.evaluations)).toBe(FENS.length);
  });

  it('fails keeping what is done when one engine fails, and stops the others', async () => {
    const { open, opened } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    act(() => {
      opened[0]?.answer();
    });
    await waitFor(() => {
      expect(counted(result.current.state.evaluations)).toBe(1);
    });
    act(() => {
      opened[1]?.fail();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('failed');
    });
    expect(counted(result.current.state.evaluations)).toBe(1);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('says unsupported when no engine can start', () => {
    const { result } = renderHook(() =>
      useGameAnalysis(FENS, () => {
        throw new Error('no Worker');
      }),
    );
    act(() => {
      result.current.start();
    });
    expect(result.current.state.status).toBe('unsupported');
  });

  it('starts from a saved analysis without opening an engine (R-289)', () => {
    const open = vi.fn<() => Engine>();
    const saved = FENS.map(() => ({
      score: { kind: 'cp', cp: 0 } as const,
      best: ['g1f3'],
    }));
    const { result } = renderHook(() =>
      useGameAnalysis(FENS, open, analysedRun(saved)),
    );
    expect(result.current.state).toEqual({
      status: 'done',
      evaluations: saved,
    });
    expect(open).not.toHaveBeenCalled();
  });
});
