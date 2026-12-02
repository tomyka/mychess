import { describe, expect, it } from 'vitest';
import { parseInfo, parseBestMove } from './uci';

describe('parseInfo', () => {
  it('reads a centipawn score and the line', () => {
    expect(
      parseInfo(
        'info depth 14 seldepth 18 multipv 1 score cp 34 nodes 98123 nps 812000 hashfull 21 time 120 pv e2e4 e7e5 g1f3',
      ),
    ).toEqual({ score: { kind: 'cp', cp: 34 }, pv: ['e2e4', 'e7e5', 'g1f3'] });
  });
  it('reads a mate score', () => {
    expect(parseInfo('info depth 9 score mate -3 nodes 5000 pv h5f7')).toEqual({
      score: { kind: 'mate', moves: -3 },
      pv: ['h5f7'],
    });
  });
  it('skips a bound, a line with no score and other output', () => {
    expect(
      parseInfo('info depth 12 score cp 50 lowerbound nodes 1 pv e2e4'),
    ).toBeNull();
    expect(
      parseInfo('info depth 12 currmove e2e4 currmovenumber 1'),
    ).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('reads the best move, or none', () => {
    expect(parseBestMove('bestmove g1f3 ponder d7d5')).toBe('g1f3');
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });
});
