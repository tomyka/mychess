import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  advantageFill,
  fromSideToMove,
  winningChances,
  winPercent,
  type Score,
} from './score';

describe('winningChances (scalachess WinPercent.winningChances)', () => {
  it('is 0 for an equal position', () => {
    expect(winningChances(0)).toBe(0);
  });
  it('follows the logistic curve with multiplier -0.00368208', () => {
    expect(winningChances(100)).toBeCloseTo(0.182052, 5);
    expect(winningChances(-300)).toBeCloseTo(-0.502251, 5);
  });
  it('stays within -1 and 1 and rises with the score', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5000, max: 5000 }), (cp) => {
        const w = winningChances(cp);
        expect(w).toBeGreaterThanOrEqual(-1);
        expect(w).toBeLessThanOrEqual(1);
        expect(winningChances(cp + 1)).toBeGreaterThanOrEqual(w);
      }),
    );
  });
});

describe('winPercent (scalachess WinPercent.fromScore)', () => {
  const cp = (value: number): Score => ({ kind: 'cp', cp: value });
  it('is 50 at 0 and clamps centipawns at 1000', () => {
    expect(winPercent(cp(0))).toBe(50);
    expect(winPercent(cp(5000))).toBe(winPercent(cp(1000)));
    expect(winPercent(cp(-5000))).toBe(winPercent(cp(-1000)));
  });
  it('treats a mate as the 1000 ceiling for the mating side', () => {
    expect(winPercent({ kind: 'mate', moves: 3 })).toBe(winPercent(cp(1000)));
    expect(winPercent({ kind: 'mate', moves: -2 })).toBe(winPercent(cp(-1000)));
  });
  it('treats a won game as the ceiling for the winner', () => {
    expect(winPercent({ kind: 'won', winner: 'white' })).toBe(
      winPercent(cp(1000)),
    );
    expect(winPercent({ kind: 'won', winner: 'black' })).toBe(
      winPercent(cp(-1000)),
    );
  });
});

describe('fromSideToMove', () => {
  it('keeps a score of White to move as it is', () => {
    expect(fromSideToMove({ kind: 'cp', cp: 34 }, 'w')).toEqual({
      kind: 'cp',
      cp: 34,
    });
  });
  it("turns a score of Black to move to White's side", () => {
    expect(fromSideToMove({ kind: 'cp', cp: 34 }, 'b')).toEqual({
      kind: 'cp',
      cp: -34,
    });
    expect(fromSideToMove({ kind: 'mate', moves: 2 }, 'b')).toEqual({
      kind: 'mate',
      moves: -2,
    });
  });
});

describe('advantageFill', () => {
  it('is half for an even position and follows the win chance', () => {
    expect(advantageFill({ kind: 'cp', cp: 0 })).toBe(50);
    expect(advantageFill({ kind: 'cp', cp: 100 })).toBeGreaterThan(55);
    expect(advantageFill({ kind: 'cp', cp: -100 })).toBeLessThan(45);
  });

  it('keeps a sliver for the side that is lost', () => {
    const mate = advantageFill({ kind: 'mate', moves: 3 });
    expect(mate).toBeGreaterThan(97);
    expect(mate).toBeLessThanOrEqual(98);
    expect(advantageFill({ kind: 'mate', moves: -3 })).toBeCloseTo(100 - mate);
    expect(advantageFill({ kind: 'won', winner: 'black' })).toBeCloseTo(
      100 - mate,
    );
    expect(advantageFill({ kind: 'cp', cp: 100_000 })).toBe(mate);
  });
});
