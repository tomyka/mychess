import { describe, expect, it } from 'vitest';
import { visitOrder } from './visit-order';

describe('visitOrder', () => {
  it('starts at the viewed ply and fans out, the later ply first on a tie', () => {
    expect(visitOrder(7, 3, () => false)).toEqual([3, 4, 2, 5, 1, 6, 0]);
  });

  it('runs off one end and carries on at the other', () => {
    expect(visitOrder(5, 0, () => false)).toEqual([0, 1, 2, 3, 4]);
    expect(visitOrder(5, 4, () => false)).toEqual([4, 3, 2, 1, 0]);
  });

  it('leaves out plies that are skipped', () => {
    expect(visitOrder(5, 2, (ply) => ply === 2 || ply === 3)).toEqual([
      1, 4, 0,
    ]);
  });

  it('clamps a ply outside the game and gives nothing for an empty game', () => {
    expect(visitOrder(3, 99, () => false)).toEqual([2, 1, 0]);
    expect(visitOrder(3, -4, () => false)).toEqual([0, 1, 2]);
    expect(visitOrder(0, 0, () => false)).toEqual([]);
  });
});
