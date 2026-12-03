import { ENGINE_START_TIMEOUT_MS } from '@mychess/chess';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStockfishEngine, type WorkerLike } from './stockfish-engine';

/** A worker that answers each command with scripted lines. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly sent: string[] = [];
  terminated = false;
  holdGo = false;
  private held: readonly string[] = [];
  private readonly answers: Record<string, readonly string[]>;
  constructor(answers: Record<string, readonly string[]>) {
    this.answers = answers;
  }
  postMessage(command: string): void {
    this.sent.push(command);
    const key = command.startsWith('go ') ? 'go' : command;
    const lines = this.answers[key] ?? [];
    if (key === 'go' && this.holdGo) this.held = lines;
    else this.emitAll(lines);
  }
  /** Delivers the held answer of the last `go`. */
  answerGo(): void {
    this.emitAll(this.held);
    this.held = [];
  }
  emit(data: unknown): void {
    this.onmessage?.(new MessageEvent('message', { data }));
  }
  private emitAll(lines: readonly string[]): void {
    for (const line of lines)
      queueMicrotask(() => {
        this.emit(line);
      });
  }
  terminate(): void {
    this.terminated = true;
  }
}

const READY = { uci: ['uciok'], isready: ['readyok'] };
const BLACK_TO_MOVE =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('createStockfishEngine start-up (R-294)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fails a search with a load failure when the engine never says readyok', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker({ uci: ['uciok'] });
    const search = createStockfishEngine(worker).evaluate(BLACK_TO_MOVE, 10);
    const caught = search.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(ENGINE_START_TIMEOUT_MS);
    expect(await caught).toEqual(new Error('engine did not start'));
  });

  it('keeps waiting until the deadline, not before', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker({ uci: ['uciok'] });
    const search = createStockfishEngine(worker).evaluate(BLACK_TO_MOVE, 10);
    const settled = vi.fn();
    search.then(settled, settled);
    await vi.advanceTimersByTimeAsync(ENGINE_START_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledOnce();
  });

  it('does not cut a search short once the engine is ready', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker({
      ...READY,
      go: ['info depth 5 score cp 10 nodes 9 pv e2e4', 'bestmove e2e4'],
    });
    worker.holdGo = true;
    const search = createStockfishEngine(worker).evaluate(BLACK_TO_MOVE, 10);
    await vi.advanceTimersByTimeAsync(ENGINE_START_TIMEOUT_MS * 3);
    worker.answerGo();
    await expect(search).resolves.toMatchObject({ best: ['e2e4'] });
  });

  it('stops the clock when the engine is disposed first', () => {
    vi.useFakeTimers();
    const engine = createStockfishEngine(new FakeWorker({ uci: ['uciok'] }));
    engine.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createStockfishEngine', () => {
  it("evaluates a position with a node budget, from White's side", async () => {
    const worker = new FakeWorker({
      ...READY,
      go: [
        'info depth 10 score cp 20 nodes 100 pv e7e5',
        'info depth 12 score cp 25 nodes 400000 pv c7c5 g1f3',
        'bestmove c7c5 ponder g1f3',
      ],
    });
    const engine = createStockfishEngine(worker);
    await expect(engine.evaluate(BLACK_TO_MOVE, 400_000)).resolves.toEqual({
      score: { kind: 'cp', cp: -25 },
      best: ['c7c5', 'g1f3'],
    });
    expect(worker.sent).toEqual([
      'uci',
      'isready',
      'ucinewgame',
      `position fen ${BLACK_TO_MOVE}`,
      'go nodes 400000',
    ]);
  });

  it('asks one position at a time, in order', async () => {
    const worker = new FakeWorker({
      ...READY,
      go: ['info depth 5 score cp 10 nodes 9 pv e2e4', 'bestmove e2e4'],
    });
    worker.holdGo = true;
    const engine = createStockfishEngine(worker);
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const both = Promise.all([
      engine.evaluate(start, 10),
      engine.evaluate(start, 10),
    ]);
    const positions = () =>
      worker.sent.filter((c) => c.startsWith('position fen '));
    await vi.waitFor(() => {
      expect(worker.sent).toContain('go nodes 10');
    });
    // waitFor passes on a timer poll, after every microtask: an unserialized
    // engine would have sent both positions by now.
    expect(positions()).toHaveLength(1);
    worker.answerGo();
    await vi.waitFor(() => {
      expect(positions()).toHaveLength(2);
    });
    worker.answerGo();
    const results = await both;
    expect(results.map((e) => e.score)).toEqual([
      { kind: 'cp', cp: 10 },
      { kind: 'cp', cp: 10 },
    ]);
  });

  it('fails every waiting evaluation when the worker fails', async () => {
    const worker = new FakeWorker(READY);
    const engine = createStockfishEngine(worker);
    const pending = engine.evaluate(BLACK_TO_MOVE, 10);
    worker.onerror?.(new ErrorEvent('error'));
    await expect(pending).rejects.toThrow('engine failed');
  });

  it('fails an evaluation that is searching when the worker fails', async () => {
    const worker = new FakeWorker(READY);
    worker.holdGo = true;
    const engine = createStockfishEngine(worker);
    const pending = engine.evaluate(BLACK_TO_MOVE, 10);
    await vi.waitFor(() => {
      expect(worker.sent).toContain('go nodes 10');
    });
    worker.onerror?.(new ErrorEvent('error'));
    await expect(pending).rejects.toThrow('engine failed');
  });

  it('fails the search when the worker sends something that is not text', async () => {
    const worker = new FakeWorker(READY);
    worker.holdGo = true;
    const engine = createStockfishEngine(worker);
    const pending = engine.evaluate(BLACK_TO_MOVE, 10);
    await vi.waitFor(() => {
      expect(worker.sent).toContain('go nodes 10');
    });
    worker.emit(42);
    await expect(pending).rejects.toThrow('engine failed');
  });

  it('fails when the search ends without a score', async () => {
    const worker = new FakeWorker({ ...READY, go: ['bestmove (none)'] });
    const engine = createStockfishEngine(worker);
    await expect(engine.evaluate(BLACK_TO_MOVE, 10)).rejects.toThrow(
      'engine gave no score',
    );
  });

  it('ends the worker when disposed', () => {
    const worker = new FakeWorker(READY);
    createStockfishEngine(worker).dispose();
    expect(worker.terminated).toBe(true);
  });

  it('fails an open evaluation when disposed', async () => {
    const worker = new FakeWorker(READY);
    worker.holdGo = true;
    const engine = createStockfishEngine(worker);
    const pending = engine.evaluate(BLACK_TO_MOVE, 10);
    await vi.waitFor(() => {
      expect(worker.sent).toContain('go nodes 10');
    });
    engine.dispose();
    await expect(pending).rejects.toThrow('engine disposed');
  });

  it('fails an evaluation asked after dispose', async () => {
    const engine = createStockfishEngine(new FakeWorker(READY));
    engine.dispose();
    await expect(engine.evaluate(BLACK_TO_MOVE, 10)).rejects.toThrow(
      'engine disposed',
    );
  });
});
