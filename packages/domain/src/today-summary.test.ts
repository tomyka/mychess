import {
  allowanceOf,
  DAY_MS,
  importPgn,
  playerKeys,
  startReview,
  type ReviewState,
  type TrainingDay,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { todaySummary } from './today-summary';
import { DEFAULT_TRAINING_SETTINGS, type TrainingSettings } from './training';

const NOW = new Date('2026-11-25T08:00:00Z');

const imported = importPgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
if (!imported.ok) throw new Error('fixture PGN');
const GRAPH = imported.value.graph;
const KEYS = playerKeys(GRAPH);

/** A Review of `key` started a day before NOW: due now. */
const dueNow = (key: string): ReviewState =>
  startReview(key, new Date(NOW.getTime() - DAY_MS));

/** A Review of `key` started at NOW: due a day later. */
const fresh = (key: string): ReviewState => startReview(key, NOW);

/** One trained repertoire holding `reviews`, `left` Reviews left today. */
function day(
  reviews: readonly ReviewState[],
  left = 20,
  variationsPerDay = DEFAULT_TRAINING_SETTINGS.variationsPerDay,
): TrainingDay {
  return {
    repertoires: [{ id: 'r', graph: GRAPH, paused: false }],
    reviews: new Map(reviews.map((r) => [r.key, r])),
    tracked: new Set(reviews.map((r) => r.key)),
    skippedLearnPass: new Set(),
    allowance: allowanceOf({ variationsPerDay }),
    openVariations: new Map(),
    limits: { reviews: left },
  };
}

/** The player's settings as the snapshot reads them: no variations a day. */
type SnapshotSettings = Omit<TrainingSettings, 'variationsPerDay'>;
const settings = (over: Partial<SnapshotSettings> = {}): SnapshotSettings => ({
  reviewBudget: DEFAULT_TRAINING_SETTINGS.reviewBudget,
  breakEvery: DEFAULT_TRAINING_SETTINGS.breakEvery,
  learningHold: DEFAULT_TRAINING_SETTINGS.learningHold,
  learnArrows: DEFAULT_TRAINING_SETTINGS.learnArrows,
  ...over,
});

describe('todaySummary (U1-M1-3)', () => {
  it('cuts today’s due moves at the budget left and names the backlog (R-300, R-302)', () => {
    expect(KEYS).toHaveLength(3);
    const summary = todaySummary(
      day(KEYS.map(dueNow), 2),
      settings({ reviewBudget: 2 }),
      NOW,
    );
    expect(summary).toMatchObject({
      due: 2,
      waiting: 3,
      catchUpDays: 2,
      // 2 moves at 8 s: 16 s, rounded up to a minute.
      minutes: 1,
      nextDue: null,
      fromGames: 0,
    });
  });

  it('forecasts today at what is left and the next six days at the budget (R-303, R-311)', () => {
    const summary = todaySummary(
      day(KEYS.map(dueNow), 2),
      settings({ reviewBudget: 2 }),
      NOW,
    );
    expect(summary.forecast).toEqual([2, 1, 0, 0, 0, 0, 0]);
  });

  it('holds learning back only when more Reviews wait than the hold (R-302)', () => {
    const waiting = day(KEYS.map(dueNow));
    expect(
      todaySummary(waiting, settings({ learningHold: 2 }), NOW).learningHeld,
    ).toBe(true);
    expect(
      todaySummary(waiting, settings({ learningHold: 3 }), NOW).learningHeld,
    ).toBe(false);
    expect(
      todaySummary(waiting, settings({ learningHold: null }), NOW).learningHeld,
    ).toBe(false);
  });

  it('reads the pace with the variations a day the Allowance applies (R-269, R-301)', () => {
    const reviews = KEYS.map(fresh);
    expect(todaySummary(day(reviews), settings(), NOW).pace).toBe('steady');
    expect(
      todaySummary(
        day(reviews, 20, DEFAULT_TRAINING_SETTINGS.variationsPerDay + 7),
        settings(),
        NOW,
      ).pace,
    ).toBe('custom');
  });

  it('gives the next review time when nothing is due', () => {
    const summary = todaySummary(day(KEYS.map(fresh)), settings(), NOW);
    expect(summary).toMatchObject({
      due: 0,
      waiting: 0,
      catchUpDays: 0,
      minutes: 0,
      nextDue: new Date(NOW.getTime() + DAY_MS),
    });
    expect(summary.forecast).toEqual([0, 3, 0, 0, 0, 0, 0]);
  });
});
