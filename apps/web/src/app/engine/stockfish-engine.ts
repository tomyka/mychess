import {
  ENGINE_START_TIMEOUT_MS,
  fromSideToMove,
  sideToMove,
  type MoverScore,
  type PositionEvaluation,
} from '@mychess/chess';
import { z } from 'zod';
import type { Engine } from './engine';
import { parseBestMove, parseInfo } from './uci';

/** The vendored engine's version (ADR 0011): its folder and its saved name follow it. */
const ENGINE_VERSION = '19.0.1';
/** Its folder: versioned, served from this site. */
const ENGINE_DIR = `/engine/stockfish-${ENGINE_VERSION}`;

/** The engine files: the worker script, its WebAssembly, its licence and its source note. */
export const ENGINE_FILES = {
  worker: `${ENGINE_DIR}/stockfish-19-lite-single.js`,
  wasm: `${ENGINE_DIR}/stockfish-19-lite-single.wasm`,
  licence: `${ENGINE_DIR}/Copying.txt`,
  source: `${ENGINE_DIR}/SOURCE.md`,
} as const;

/** The engine as a saved analysis names it (#473): this vendored build, lite. */
export const ENGINE_ID = `stockfish-${ENGINE_VERSION}-lite`;

/** What the engine needs of a Web Worker. */
export interface WorkerLike {
  postMessage(command: string): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

const lineSchema = z.string();

interface Search {
  readonly turn: 'w' | 'b';
  last: { readonly score: MoverScore; readonly pv: readonly string[] } | null;
  readonly resolve: (evaluation: PositionEvaluation) => void;
  readonly reject: (error: Error) => void;
}

/** A promise and the function that fulfils it. */
function openLatch(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * The latch of "the engine said readyok", with a deadline (R-294): a worker
 * whose engine file fails to load can stay silent, with no error event, so
 * `onTimeout` gets a load failure when the wait passes
 * ENGINE_START_TIMEOUT_MS. It covers start-up only, never a search.
 */
function openReadiness(onTimeout: (error: Error) => void): {
  promise: Promise<void>;
  ready: () => void;
} {
  const { promise, resolve } = openLatch();
  const timer = setTimeout(() => {
    onTimeout(new Error('engine did not start'));
  }, ENGINE_START_TIMEOUT_MS);
  return {
    promise,
    ready: () => {
      clearTimeout(timer);
      resolve();
    },
  };
}

function settle(done: Search): void {
  if (done.last === null) done.reject(new Error('engine gave no score'));
  else
    done.resolve({
      score: fromSideToMove(done.last.score, done.turn),
      best: done.last.pv,
    });
}

/**
 * Stockfish over UCI in `worker` (R-286): one search at a time, each with
 * a fixed node budget; scores come back from White's side.
 */
export function createStockfishEngine(worker: WorkerLike): Engine {
  let chain: Promise<unknown> = Promise.resolve();
  let search: Search | null = null;
  let failure: Error | null = null;
  const { promise: isReady, ready } = openReadiness(fail);

  function finish(): void {
    const done = search;
    search = null;
    if (done !== null) settle(done);
  }

  function fail(error: Error): void {
    failure ??= error;
    search?.reject(failure);
    search = null;
    ready(); // a search still waiting for readyok reaches the failure
  }

  worker.onmessage = (event) => {
    const parsed = lineSchema.safeParse(event.data);
    if (!parsed.success) {
      fail(new Error('engine failed'));
      return;
    }
    const line = parsed.data;
    if (line === 'readyok') ready();
    const info = parseInfo(line);
    if (info !== null && search !== null) search.last = info;
    if (parseBestMove(line) !== undefined) finish();
  };
  worker.onerror = () => {
    fail(new Error('engine failed'));
  };
  worker.postMessage('uci');
  worker.postMessage('isready');

  async function run(fen: string, nodes: number): Promise<PositionEvaluation> {
    await isReady;
    if (failure !== null) throw failure;
    return new Promise((resolve, reject) => {
      search = {
        turn: sideToMove(fen),
        last: null,
        resolve,
        reject,
      };
      // A clean hash for every search (R-297): the result is the position's, not the history's.
      worker.postMessage('ucinewgame');
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go nodes ${String(nodes)}`);
    });
  }

  return {
    evaluate(fen, nodes) {
      const next = chain.then(() => run(fen, nodes));
      chain = next.catch(() => undefined);
      return next;
    },
    dispose() {
      fail(new Error('engine disposed'));
      worker.terminate();
    },
  };
}

/**
 * The real engine: a Web Worker on the vendored file. Throws where the
 * browser has no WebAssembly, before any download, so the panel says the
 * browser cannot analyse instead of waiting on an engine that never starts.
 */
export function openStockfish(): Engine {
  if (typeof WebAssembly === 'undefined')
    throw new Error('no WebAssembly in this browser');
  // The worker URL stays this constant, with no `#fragment`: stockfish.js
  // reads the address of its .wasm from location.hash, so a fragment here
  // would load the engine binary from wherever the fragment points.
  return createStockfishEngine(new Worker(ENGINE_FILES.worker));
}
