import { describe, expect, it } from 'vitest';
import {
  cursorMayAdvance,
  GAMES_PER_PLAYER_MAX,
  ownGameNames,
  roomLeft,
} from './imported-game';

describe('cursorMayAdvance', () => {
  it('may when no game was left out for lack of room', () => {
    expect(cursorMayAdvance([])).toBe(true);
  });

  it.each([[[1]], [[2, 3]]])('may not when games %j were left out', (left) => {
    expect(cursorMayAdvance(left)).toBe(false);
  });
});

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
