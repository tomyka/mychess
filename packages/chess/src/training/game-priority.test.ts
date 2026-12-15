import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { moveKey } from '../repertoire/graph';
import { START_KEY } from '../position-key';
import {
  byRank,
  fromGames,
  gameWeight,
  GAME_HALF_LIFE_DAYS,
  movesWeight,
  NO_PRIORITY,
  priorityRank,
  weightedCounts,
  type ReviewPriority,
} from './game-priority';
import { DAY_MS } from './schedule';

const now = new Date('2026-12-14T12:00:00Z');
const daysAgo = (days: number): Date => new Date(now.getTime() - days * DAY_MS);

describe('gameWeight', () => {
  it('is 1 for a game played now and halves every 90 days', () => {
    expect(GAME_HALF_LIFE_DAYS).toBe(90);
    expect(gameWeight(now, now)).toBe(1);
    expect(gameWeight(daysAgo(90), now)).toBeCloseTo(0.5, 10);
    expect(gameWeight(daysAgo(180), now)).toBeCloseTo(0.25, 10);
  });

  it('is 1 for a game dated after now', () => {
    expect(gameWeight(daysAgo(-3), now)).toBe(1);
  });

  it('never grows with age', () => {
    fc.assert(
      fc.property(fc.nat(400), fc.nat(400), (a, b) => {
        const [young, old] = a <= b ? [a, b] : [b, a];
        expect(gameWeight(daysAgo(old), now)).toBeLessThanOrEqual(
          gameWeight(daysAgo(young), now),
        );
      }),
    );
  });
});

describe('weightedCounts', () => {
  it('sums each key over its games, each weighed by its age', () => {
    const counts = weightedCounts(
      [
        { key: 'a', playedAt: now, games: 2 },
        { key: 'a', playedAt: daysAgo(90), games: 2 },
        { key: 'b', playedAt: daysAgo(180), games: 4 },
      ],
      now,
    );
    expect(counts.get('a')).toBeCloseTo(3, 10);
    expect(counts.get('b')).toBeCloseTo(1, 10);
    expect(counts.size).toBe(2);
  });
});

const E4 = moveKey(START_KEY, 'e4');
const D4 = moveKey(START_KEY, 'd4');
const priority = (
  mistakes: [string, number][],
  frequency: [string, number][],
): ReviewPriority => ({
  mistakes: new Map(mistakes),
  frequency: new Map(frequency),
});

describe('priorityRank', () => {
  it('puts a real-game mistake first, weighed by its mistakes', () => {
    const p = priority([[E4, 1.5]], [[START_KEY, 9]]);
    expect(priorityRank(p, E4)).toEqual({ group: 0, weight: 1.5 });
    expect(priorityRank(p, D4)).toEqual({ group: 1, weight: 9 });
  });

  it('puts a move never reached in games last', () => {
    expect(priorityRank(NO_PRIORITY, E4)).toEqual({ group: 2, weight: 0 });
    expect(fromGames(NO_PRIORITY, E4)).toBe(false);
    expect(fromGames(priority([], [[START_KEY, 0.2]]), E4)).toBe(true);
  });

  it('orders the lower group first, then the heavier', () => {
    expect(
      byRank({ group: 0, weight: 1 }, { group: 1, weight: 5 }),
    ).toBeLessThan(0);
    expect(
      byRank({ group: 1, weight: 5 }, { group: 1, weight: 2 }),
    ).toBeLessThan(0);
    expect(byRank({ group: 2, weight: 0 }, { group: 2, weight: 0 })).toBe(0);
  });
});

describe('movesWeight', () => {
  it('counts each position once and adds the mistakes on the moves', () => {
    const p = priority(
      [[D4, 0.5]],
      [
        [START_KEY, 2],
        ['other', 7],
      ],
    );
    expect(movesWeight(p, [E4, D4])).toBeCloseTo(2.5, 10);
    expect(movesWeight(NO_PRIORITY, [E4])).toBe(0);
  });
});
