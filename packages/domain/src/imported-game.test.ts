import { describe, expect, it } from 'vitest';
import {
  cursorMayAdvance,
  GAMES_PAGE_SIZE,
  GAMES_PAGES_MAX,
  GAMES_PER_PLAYER_MAX,
  gamesShown,
  ownGameNames,
  roomLeft,
} from './imported-game';

describe('My games pages (#434)', () => {
  it('shows 25 games a page, up to the 200 pages that hold every kept game', () => {
    expect(GAMES_PAGE_SIZE).toBe(25);
    expect(GAMES_PAGES_MAX).toBe(200);
    expect(GAMES_PAGE_SIZE * GAMES_PAGES_MAX).toBe(GAMES_PER_PLAYER_MAX);
  });

  it.each([
    [1, 25],
    [2, 50],
    [200, 5_000],
  ])('shows the games of %i pages: %i', (pages, games) => {
    expect(gamesShown(pages)).toBe(games);
  });
});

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
