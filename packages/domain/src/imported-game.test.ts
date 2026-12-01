import { describe, expect, it } from 'vitest';
import { GAMES_PER_PLAYER_MAX, ownGameNames, roomLeft } from './imported-game';

describe('ownGameNames', () => {
  it('is the display name alone without a Lichess name', () => {
    expect(ownGameNames({ displayName: 'Rokas' }, null)).toEqual(['Rokas']);
  });
  it('adds the Lichess name', () => {
    expect(ownGameNames({ displayName: 'Rokas' }, 'rokas_li')).toEqual([
      'Rokas',
      'rokas_li',
    ]);
  });
});

describe('roomLeft', () => {
  it('is what is left under the cap', () => {
    expect(roomLeft(10)).toBe(GAMES_PER_PLAYER_MAX - 10);
    expect(roomLeft(GAMES_PER_PLAYER_MAX - 2)).toBe(2);
  });
  it('is never negative', () => {
    expect(roomLeft(GAMES_PER_PLAYER_MAX)).toBe(0);
    expect(roomLeft(GAMES_PER_PLAYER_MAX + 3)).toBe(0);
  });
  it('caps at 5,000', () => {
    expect(GAMES_PER_PLAYER_MAX).toBe(5000);
  });
});
