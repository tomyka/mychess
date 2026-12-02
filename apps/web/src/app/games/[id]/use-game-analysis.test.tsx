import { gamePositions } from '@mychess/chess';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, type Mock } from 'vitest';
import type { Engine } from '../../engine/engine';
import { useGameAnalysis } from './use-game-analysis';

const FENS = gamePositions(['e4', 'e5']).map((p) => p.fen);

interface FakeEngine extends Engine {
  readonly asked: string[];
  readonly evaluate: Mock<Engine['evaluate']>;
  readonly disposed: () => boolean;
}

function fakeEngine(): FakeEngine {
  const asked: string[] = [];
  let disposed = false;
  return {
    asked,
    disposed: () => disposed,
    evaluate: vi.fn<Engine['evaluate']>((fen) => {
      asked.push(fen);
      return Promise.resolve({
        score: { kind: 'cp', cp: 10 } as const,
        pv: ['g1f3'],
      });
    }),
    dispose: () => {
      disposed = true;
    },
  };
}

const CP = { score: { kind: 'cp', cp: 10 } as const, pv: ['g1f3'] };

interface GatedEngine extends Engine {
  readonly asked: string[];
  readonly disposed: () => boolean;
  /** Answers the oldest unanswered question. */
  readonly answer: () => void;
}

/** Each evaluate waits for `answer`; dispose rejects what is open, as the real one. */
function gatedEngine(): GatedEngine {
  const asked: string[] = [];
  const open: { resolve: () => void; reject: (reason: Error) => void }[] = [];
  let disposed = false;
  return {
    asked,
    disposed: () => disposed,
    answer: () => {
      open.shift()?.resolve();
    },
    evaluate: (fen) => {
      asked.push(fen);
      return new Promise((resolve, reject) => {
        open.push({
          resolve: () => {
            resolve(CP);
          },
          reject,
        });
      });
    },
    dispose: () => {
      disposed = true;
      for (const pending of open.splice(0))
        pending.reject(new Error('engine disposed'));
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('useGameAnalysis', () => {
  it('evaluates every position in order, ends done and releases the engine', async () => {
    const engine = fakeEngine();
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(engine.asked).toEqual(FENS);
    expect(result.current.state.evaluations).toHaveLength(3);
    expect(engine.disposed()).toBe(true);
  });

  it('scores a finished game without the engine', async () => {
    const mate = gamePositions(['f3', 'e5', 'g4', 'Qh4#']).map((p) => p.fen);
    const engine = fakeEngine();
    const { result } = renderHook(() => useGameAnalysis(mate, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(engine.asked).toHaveLength(4);
    expect(result.current.state.evaluations[4]?.score).toEqual({
      kind: 'won',
      winner: 'black',
    });
  });

  it('stops the engine on Stop', () => {
    const engine = fakeEngine();
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
      result.current.stop();
    });
    expect(result.current.state.status).toBe('stopped');
    expect(engine.disposed()).toBe(true);
  });

  it('stops the engine when the page goes, and asks nothing more', async () => {
    const engine = gatedEngine();
    const { result, unmount } = renderHook(() =>
      useGameAnalysis(FENS, () => engine),
    );
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(engine.asked).toHaveLength(1);
    });
    unmount();
    await flush();
    expect(engine.disposed()).toBe(true);
    expect(engine.asked).toHaveLength(1);
  });

  it('stays stopped when Stop rejects the search in flight', async () => {
    const engine = gatedEngine();
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(engine.asked).toHaveLength(1);
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    expect(result.current.state).toEqual({
      status: 'stopped',
      evaluations: [],
    });
    expect(engine.asked).toHaveLength(1);
  });

  it('continues after Stop without asking a position twice', async () => {
    const first = gatedEngine();
    const second = fakeEngine();
    const engines = [first, second];
    const { result } = renderHook(() =>
      useGameAnalysis(FENS, () => engines.shift() ?? second),
    );
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(first.asked).toHaveLength(1);
    });
    act(() => {
      first.answer();
    });
    await waitFor(() => {
      expect(result.current.state.evaluations).toHaveLength(1);
    });
    await waitFor(() => {
      expect(first.asked).toHaveLength(2);
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    expect(result.current.state.evaluations).toHaveLength(1);
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(second.asked).toEqual(FENS.slice(1));
    expect(result.current.state.evaluations).toHaveLength(FENS.length);
  });

  it('fails keeping what is done when the engine fails', async () => {
    const engine = fakeEngine();
    engine.evaluate.mockResolvedValueOnce(CP);
    engine.evaluate.mockRejectedValueOnce(new Error('engine failed'));
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('failed');
    });
    expect(result.current.state.evaluations).toHaveLength(1);
    expect(engine.disposed()).toBe(true);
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
});
