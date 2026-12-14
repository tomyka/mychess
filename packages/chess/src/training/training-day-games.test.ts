/**
 * R-315 on a training day: the session asks in the games' order and
 * Today's hero counts the moves it asks that come from the player's games.
 */
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { playerKeys, type RepertoireGraph } from '../repertoire/graph';
import { allowanceOf } from './allowance';
import { NO_PRIORITY, type ReviewPriority } from './game-priority';
import { DAY_MS, startReview } from './schedule';
import { dueReviews, fromGamesCount, type TrainingDay } from './training-day';

const NOW = new Date('2026-12-14T08:00:00Z');

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const italian = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *');
const keys = playerKeys(italian);
const [E4 = '', NF3 = '', BC4 = '', C3 = ''] = keys;

const day = (priority: ReviewPriority, budget = 20): TrainingDay => ({
  repertoires: [{ id: 'a', graph: italian, paused: false }],
  // The later a move, the longer overdue: R-300 asks 4. c3 first.
  reviews: new Map(
    keys.map((k, i) => [
      k,
      startReview(k, new Date(NOW.getTime() - (i + 2) * 3 * DAY_MS)),
    ]),
  ),
  tracked: new Set(keys),
  skippedLearnPass: new Set(),
  allowance: allowanceOf({ variationsPerDay: 1 }),
  openVariations: new Map(),
  limits: { reviews: budget },
  priority,
});

const position = (key: string): string => key.split('|')[0] ?? '';

describe('a training day with real games (R-315)', () => {
  const games: ReviewPriority = {
    mistakes: new Map([[NF3, 1]]),
    frequency: new Map([[position(E4), 4]]),
  };

  it('asks the mistake, then the position reached, then the rest by risk', () => {
    expect(dueReviews(day(NO_PRIORITY), NOW).map((i) => i.key)).toEqual([
      C3,
      BC4,
      NF3,
      E4,
    ]);
    expect(dueReviews(day(games), NOW).map((i) => i.key)).toEqual([
      NF3,
      E4,
      C3,
      BC4,
    ]);
  });

  it('counts the moves the session asks that come from games', () => {
    expect(fromGamesCount(day(games), NOW)).toBe(2);
    expect(fromGamesCount(day(games, 1), NOW)).toBe(1);
    expect(fromGamesCount(day(NO_PRIORITY), NOW)).toBe(0);
  });
});
