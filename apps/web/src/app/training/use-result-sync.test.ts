import type { TrainingResult } from '@mychess/domain';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { enqueue, pending, queueKey } from './result-queue';
import {
  browserStore,
  SYNC_INTERVAL_MS,
  useQueuedLearned,
  useResultSync,
} from './use-result-sync';

const REPERTOIRE = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const KEY = queueKey('rokas');

const result = (n: number): TrainingResult => ({
  resultId: `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`,
  kind: 'pass',
  moveKey: `k${n.toString()}|d4`,
  repertoireId: REPERTOIRE,
  answeredAt: new Date(Date.UTC(2026, 9, 20, 8, 0, n)),
});

const sentSchema = z.array(z.object({ resultId: z.string() }));

/** The result ids a post sent. */
const sentIds = (init: RequestInit): string[] =>
  sentSchema
    .parse(JSON.parse(typeof init.body === 'string' ? init.body : '[]'))
    .map(({ resultId }) => resultId);

/** The server answering every result it is sent. */
const answering = (_url: string, init: RequestInit): Promise<Response> =>
  Promise.resolve(
    Response.json({
      answers: sentIds(init).map((resultId) => ({
        resultId,
        status: 'applied',
      })),
    }),
  );

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

const fetchMock =
  vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

/** Lets the posts and their responses finish (real I/O ticks; timers are fake). */
const settle = () =>
  act(async () => {
    for (let tick = 0; tick < 10; tick += 1)
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
  });

/** The batches posted so far, as their result ids. */
const posted = () => fetchMock.mock.calls.map(([, init]) => sentIds(init));

const storage = browserStore(KEY, () => window.localStorage);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  window.localStorage.clear();
  fetchMock.mockReset().mockImplementation(answering);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('useResultSync', () => {
  it('posts a recorded result, never counting it unsynced while it saves', async () => {
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    act(() => {
      hook.current.record(result(1));
    });
    // In flight is not unsynced: the R-60 banner waits for a failed post (#324).
    expect(hook.current.unsynced).toBe(0);
    await settle();
    expect(hook.current.unsynced).toBe(0);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/training/results',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(posted()).toEqual([[result(1).resultId]]);
    expect(pending(storage)).toEqual([]);
  });

  it('keeps a result it could not send and retries every 30 s', async () => {
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    act(() => {
      hook.current.record(result(1));
    });
    await settle();
    expect(hook.current.unsynced).toBe(1);
    expect(pending(storage)).toEqual([result(1)]);

    fetchMock.mockImplementation(answering);
    await act(() => vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS - 1));
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(1));
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(hook.current.unsynced).toBe(0);

    // Nothing left: no more posts.
    await act(() => vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS * 3));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(['online', 'pageshow'])('flushes on %s', async (event) => {
    enqueue(storage, result(1));
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    expect(hook.current.unsynced).toBe(1);

    fetchMock.mockImplementation(answering);
    act(() => {
      window.dispatchEvent(new Event(event));
    });
    await settle();
    expect(hook.current.unsynced).toBe(0);
  });

  it('flushes on retry', async () => {
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    act(() => {
      hook.current.record(result(1));
    });
    await settle();
    fetchMock.mockImplementation(answering);
    act(() => {
      hook.current.retry();
    });
    await settle();
    expect(hook.current.unsynced).toBe(0);
  });

  it('sends what an earlier visit left, at once', async () => {
    enqueue(storage, result(1));
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    expect(posted()).toEqual([[result(1).resultId]]);
    expect(hook.current.unsynced).toBe(0);
  });

  it('sends the whole queue, a batch at a time', async () => {
    for (let n = 0; n < 120; n += 1) enqueue(storage, result(n));
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    expect(posted().map((batch) => batch.length)).toEqual([50, 50, 20]);
    expect(hook.current.unsynced).toBe(0);
  });

  it('posts a result recorded during a post once that post is answered', async () => {
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    act(() => {
      hook.current.record(result(1));
    });
    // The first post is in flight now.
    expect(fetchMock).toHaveBeenCalledOnce();
    act(() => {
      hook.current.record(result(2));
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    await settle();
    expect(posted()).toEqual([[result(1).resultId], [result(2).resultId]]);
    expect(hook.current.unsynced).toBe(0);
  });

  it('counts no result unsynced while the posts that save it are in flight', async () => {
    const answers: (() => void)[] = [];
    fetchMock.mockImplementation(
      (url, init) =>
        new Promise<Response>((resolve) => {
          answers.push(() => {
            resolve(answering(url, init));
          });
        }),
    );
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    act(() => {
      hook.current.record(result(1));
    });
    act(() => {
      hook.current.record(result(2));
    });
    await settle();
    expect(hook.current.unsynced).toBe(0);
    // The first post answers; the second result is still queued and posted next.
    answers.shift()?.();
    await settle();
    expect(hook.current.unsynced).toBe(0);
    answers.shift()?.();
    await settle();
    expect(posted()).toEqual([[result(1).resultId], [result(2).resultId]]);
    expect(hook.current.unsynced).toBe(0);
  });

  it('counts what waits once a post fails, and each result recorded after', async () => {
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    act(() => {
      hook.current.record(result(1));
    });
    await settle();
    expect(hook.current.unsynced).toBe(1);
    act(() => {
      hook.current.record(result(2));
    });
    await settle();
    expect(hook.current.unsynced).toBe(2);
  });

  it('gives up on a post that hangs after 10 s: counts it unsynced and retries every 30 s', async () => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    });
    // Node's AbortSignal.timeout runs on a timer fake timers do not reach.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => {
        controller.abort(new DOMException('timed out', 'TimeoutError'));
      }, ms);
      return controller.signal;
    });
    // A server that never answers: the post ends only when it is aborted.
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    await settle();
    act(() => {
      hook.current.record(result(1));
    });
    await act(() => vi.advanceTimersByTimeAsync(9_999));
    await settle();
    expect(hook.current.unsynced).toBe(0);
    await act(() => vi.advanceTimersByTimeAsync(1));
    await settle();
    expect(hook.current.unsynced).toBe(1);
    expect(pending(storage)).toEqual([result(1)]);

    fetchMock.mockImplementation(answering);
    await act(() => vi.advanceTimersByTimeAsync(SYNC_INTERVAL_MS));
    await settle();
    expect(posted()).toEqual([[result(1).resultId], [result(1).resultId]]);
    expect(hook.current.unsynced).toBe(0);
  });

  it('counts what an earlier visit left only once its post fails', async () => {
    enqueue(storage, result(1));
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    expect(hook.current.unsynced).toBe(0);
    await settle();
    expect(hook.current.unsynced).toBe(1);
  });

  it('keeps the queue in memory when storage is refused', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    fetchMock.mockImplementation(offline);
    const { result: hook } = renderHook(() => useResultSync('rokas'));
    act(() => {
      hook.current.record(result(1));
    });
    await settle();
    expect(hook.current.unsynced).toBe(1);
    fetchMock.mockImplementation(answering);
    act(() => {
      hook.current.retry();
    });
    await settle();
    expect(posted()).toEqual([[result(1).resultId], [result(1).resultId]]);
    expect(hook.current.unsynced).toBe(0);
  });
});

describe('browserStore', () => {
  it('reads and writes the one key', () => {
    storage.write('[]');
    expect(window.localStorage.getItem(KEY)).toBe('[]');
    window.localStorage.setItem(KEY, '[1]');
    expect(storage.read()).toBe('[1]');
  });

  it('keeps the last value in memory once storage refuses a write', () => {
    const store = browserStore(KEY, () => window.localStorage);
    window.localStorage.setItem(KEY, '["old"]');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    store.write('["new"]');
    expect(store.read()).toBe('["new"]');
  });

  it('starts empty when there is no storage at all', () => {
    const store = browserStore(KEY, () => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(store.read()).toBeNull();
    store.write('[]');
    expect(store.read()).toBe('[]');
  });
});

describe('useQueuedLearned (#330 decision 2)', () => {
  const learned = (n: number): TrainingResult => ({
    ...result(n),
    kind: 'learned',
  });

  it('reads the account’s queued learned moves', () => {
    enqueue(storage, learned(1));
    enqueue(storage, result(2));
    const { result: hook } = renderHook(() => useQueuedLearned('rokas'));
    expect(hook.current).toEqual([
      {
        key: learned(1).moveKey,
        repertoireId: learned(1).repertoireId,
        at: learned(1).answeredAt,
      },
    ]);
  });

  it('reads only its own account’s queue', () => {
    enqueue(
      browserStore(queueKey('ona'), () => window.localStorage),
      learned(1),
    );
    const { result: hook } = renderHook(() => useQueuedLearned('rokas'));
    expect(hook.current).toEqual([]);
  });

  it('reads the queue once, as the page opened: later moves are the drill’s own', () => {
    const { result: hook, rerender } = renderHook(() =>
      useQueuedLearned('rokas'),
    );
    enqueue(storage, learned(1));
    rerender();
    expect(hook.current).toEqual([]);
  });

  it('gives null when rendered on the server, so hydration matches', () => {
    enqueue(storage, learned(1));
    let seen: unknown = 'unset';
    const Probe = () => {
      seen = useQueuedLearned('rokas');
      return null;
    };
    renderToString(createElement(Probe));
    expect(seen).toBeNull();
  });
});
