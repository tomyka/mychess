import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { adviceOf, type MoveLabel } from './advice';
import type { Score } from './score';

const cp = (value: number): Score => ({ kind: 'cp', cp: value });
const mate = (moves: number): Score => ({ kind: 'mate', moves });
const RANK: Record<MoveLabel | 'none', number> = {
  none: 0,
  inaccuracy: 1,
  mistake: 2,
  blunder: 3,
};

describe('adviceOf, centipawns (lila CpAdvice)', () => {
  it('marks nothing for a move that keeps the evaluation', () => {
    expect(adviceOf(cp(30), cp(25), 'white')).toBeNull();
  });
  it('marks by the drop in winning chances: 0.1, 0.2, 0.3', () => {
    // winningChances: 0 -> 0, -55 -> -0.1009, -112 -> -0.2033, -175 -> -0.3115
    expect(adviceOf(cp(0), cp(-55), 'white')).toBe('inaccuracy');
    expect(adviceOf(cp(0), cp(-112), 'white')).toBe('mistake');
    expect(adviceOf(cp(0), cp(-175), 'white')).toBe('blunder');
  });
  it("reads a drop from Black's side for a Black move", () => {
    expect(adviceOf(cp(0), cp(175), 'black')).toBe('blunder');
    expect(adviceOf(cp(0), cp(-175), 'black')).toBeNull();
  });
  it("never marks a move that improves the mover's chances", () => {
    expect(adviceOf(cp(-300), cp(200), 'white')).toBeNull();
  });
  it('gives a larger drop a label at least as severe', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -900, max: 900 }),
        fc.integer({ min: 0, max: 900 }),
        fc.integer({ min: 0, max: 300 }),
        (start, drop, more) => {
          const small = adviceOf(cp(start), cp(start - drop), 'white');
          const big = adviceOf(cp(start), cp(start - drop - more), 'white');
          expect(RANK[big ?? 'none']).toBeGreaterThanOrEqual(
            RANK[small ?? 'none'],
          );
        },
      ),
    );
  });
});

describe('adviceOf, mates (lila MateAdvice)', () => {
  it('marks a move that lets the opponent mate, by how lost it was', () => {
    expect(adviceOf(cp(0), mate(-4), 'white')).toBe('blunder');
    expect(adviceOf(cp(-800), mate(-4), 'white')).toBe('mistake');
    expect(adviceOf(cp(-1000), mate(-4), 'white')).toBe('inaccuracy');
    expect(adviceOf(cp(0), mate(4), 'black')).toBe('blunder');
  });
  it('marks a move that loses a forced mate, by what is left', () => {
    expect(adviceOf(mate(3), cp(200), 'white')).toBe('blunder');
    expect(adviceOf(mate(3), cp(800), 'white')).toBe('mistake');
    expect(adviceOf(mate(3), cp(1000), 'white')).toBe('inaccuracy');
    expect(adviceOf(mate(3), mate(-2), 'white')).toBe('blunder');
  });
  it('marks nothing for a slower mate or for mating', () => {
    expect(adviceOf(mate(2), mate(5), 'white')).toBeNull();
    expect(
      adviceOf(mate(1), { kind: 'won', winner: 'white' }, 'white'),
    ).toBeNull();
  });
  it('treats being mated on the board like a mate against the mover', () => {
    expect(adviceOf(cp(0), { kind: 'won', winner: 'black' }, 'white')).toBe(
      'blunder',
    );
  });
});
