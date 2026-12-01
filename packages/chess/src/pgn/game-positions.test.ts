import { describe, expect, it } from 'vitest';
import { gamePositions } from './game-positions';

describe('gamePositions', () => {
  it('starts at the standard position and follows every move', () => {
    const positions = gamePositions(['e4', 'e5']);
    expect(positions).toHaveLength(3);
    expect(positions[0]).toEqual({
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      san: null,
      lastMove: [],
      check: false,
    });
    expect(positions[1]?.san).toBe('e4');
    expect(positions[1]?.lastMove).toEqual(['e2', 'e4']);
    expect(positions[2]?.fen).toContain(' w KQkq - 0 2');
  });

  it('flags check', () => {
    const positions = gamePositions(['e4', 'f6', 'Qh5']);
    expect(positions[3]?.check).toBe(true);
    expect(positions[2]?.check).toBe(false);
  });

  it('stops at a move that is not legal', () => {
    expect(gamePositions(['e4', 'e4'])).toHaveLength(2);
  });
});
