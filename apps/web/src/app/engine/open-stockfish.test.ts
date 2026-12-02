import { afterEach, describe, expect, it, vi } from 'vitest';
import { openStockfish } from './stockfish-engine';

const opened: string[] = [];

/** A worker that records where it was loaded from and answers nothing. */
class RecordingWorker {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  constructor(url: string) {
    opened.push(url);
  }
  postMessage(): void {
    return undefined;
  }
  terminate(): void {
    return undefined;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  opened.length = 0;
});

describe('openStockfish', () => {
  it('loads the vendored engine file, versioned, in a worker (ADR 0011)', () => {
    vi.stubGlobal('Worker', RecordingWorker);
    openStockfish().dispose();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(
      /^\/engine\/stockfish-19\.0\.1\/stockfish-19-lite-single\.js$/,
    );
  });

  it('refuses to start where the browser has no WebAssembly, so the panel says unsupported', () => {
    vi.stubGlobal('Worker', RecordingWorker);
    vi.stubGlobal('WebAssembly', undefined);
    expect(() => openStockfish()).toThrow();
    expect(opened).toEqual([]);
  });
});
