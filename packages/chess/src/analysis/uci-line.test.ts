import { describe, expect, it } from 'vitest';
import { uciLineToSan } from './uci-line';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('uciLineToSan', () => {
  it('writes an engine line in SAN', () => {
    expect(uciLineToSan(START, ['g1f3', 'd7d5', 'c2c4'])).toEqual([
      'Nf3',
      'd5',
      'c4',
    ]);
  });
  it('promotes with the piece the line names', () => {
    const fen = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    expect(uciLineToSan(fen, ['a7a8n'])).toEqual(['a8=N']);
  });
  it('stops at the first move that is not legal', () => {
    expect(uciLineToSan(START, ['e2e4', 'e2e4', 'e7e5'])).toEqual(['e4']);
  });
  it('stops at a move chess.js would play differently from how it is written', () => {
    expect(uciLineToSan(START, ['e2e4q'])).toEqual([]);
    expect(uciLineToSan(START, ['g1f3', 'd7d5n'])).toEqual(['Nf3']);
    expect(uciLineToSan('8/P7/8/8/8/8/8/k6K w - - 0 1', ['a7a8'])).toEqual([]);
  });
  it('is empty for an empty line', () => {
    expect(uciLineToSan(START, [])).toEqual([]);
  });
});
