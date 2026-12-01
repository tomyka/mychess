// The snapshot read as chess's training day: each field reaches the rule
// that reads it. The rules themselves are chess's tests (training-day).
import {
  allowanceLeft,
  variationOwnKeys,
  dueReviews,
  learnLines,
  moveKey,
  newKeys,
  playerKeys,
  START_KEY,
  startReview,
  startedTodayIn,
  startState,
  todayRows,
  trainingCounts,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import { dayOf } from './training-day';
import type { TrainingData } from './training-data';

/** An Allowance as the page sends it. */
type AllowanceData = TrainingData['allowance'];

const NOW = new Date('2026-10-25T08:00:00Z');
const LATER = new Date('2026-10-26T08:00:00Z');
const london = graphOf(LONDON);
const taimanov = graphOf(TAIMANOV, 'black');
/** The London's first move, 1. d4: a White repertoire's own move. */
const D4 = moveKey(START_KEY, 'd4');
const LONDON_KEYS = [...new Set(playerKeys(london))];
const LONDON_VARIATION = london.variations[0]?.id ?? '';
const ALL_KEYS = [...LONDON_KEYS, ...new Set(playerKeys(taimanov))];

function data(overrides: Partial<TrainingData> = {}): TrainingData {
  return {
    mode: 'review',
    entries: [
      {
        id: 'r1',
        name: 'London',
        side: 'white',
        kind: 'own',
        active: true,
        variationTitles: {},
        graph: london,
      },
      {
        id: 'r2',
        name: 'Taimanov',
        side: 'black',
        kind: 'assigned',
        coachName: 'Ona',
        active: true,
        variationTitles: {},
        graph: taimanov,
      },
    ],
    others: [],
    reviews: [],
    tracked: [],
    knownWithoutLearning: [],
    coachNotes: [],
    limits: { reviews: 20 },
    allowance: {
      variationsPerDay: 1,
      ownVariationsPerDay: [],
      startedToday: [],
    },
    openVariations: [],
    learnArrows: true,
    now: NOW,
    ...overrides,
  };
}

/** The default Allowance, one variation a day, with `overrides`. */
const allowance = (overrides: Partial<AllowanceData>): AllowanceData => ({
  variationsPerDay: 1,
  ownVariationsPerDay: [],
  startedToday: [],
  ...overrides,
});

/** A Review of `key` due at `due`. */
function reviewDue(key: string, due: Date) {
  const review = startReview(key, NOW);
  return { ...review, fsrs: { ...review.fsrs, due } };
}

describe('a training snapshot as a training day', () => {
  it('keeps the entries in learn order, each with its id, graph and pause', () => {
    const paused = data().entries.map((e) => ({
      ...e,
      active: e.id === 'r2' ? false : e.active,
    }));
    expect(dayOf(data({ entries: paused })).repertoires).toEqual([
      { id: 'r1', graph: london, active: true },
      { id: 'r2', graph: taimanov, active: false },
    ]);
  });

  it('keys the Reviews by move, so the due ones are counted', () => {
    const day = dayOf(
      data({
        reviews: [reviewDue(D4, NOW), reviewDue('elsewhere', LATER)],
        tracked: [D4],
      }),
    );
    expect(day.reviews.get(D4)?.key).toBe(D4);
    expect(trainingCounts(day, NOW).due).toBe(1);
  });

  it('cuts a session at the session size, yet counts every due Review', () => {
    const day = dayOf(
      data({
        reviews: ALL_KEYS.map((key) => reviewDue(key, NOW)),
        tracked: ALL_KEYS,
        limits: { reviews: 10 },
      }),
    );
    expect(dueReviews(day, NOW)).toHaveLength(10);
    expect(trainingCounts(day, NOW).due).toBe(ALL_KEYS.length);
  });

  it('continues the open variation with today’s variations started, and starts none else (R-269, R-270)', () => {
    const day = dayOf(
      data({
        allowance: allowance({ startedToday: [['r1', 1]] }),
        openVariations: [['r1', LONDON_VARIATION]],
        tracked: [D4],
      }),
    );
    expect(day.openVariations).toEqual(new Map([['r1', LONDON_VARIATION]]));
    expect(newKeys(learnLines(day)).length).toBe(
      variationOwnKeys(london, LONDON_VARIATION).filter((k) => k !== D4).length,
    );
    const spent = data({
      allowance: allowance({
        startedToday: [
          ['r1', 1],
          ['r2', 1],
        ],
      }),
    });
    expect(startState(dayOf(spent), 'learn', NOW)).toEqual({
      kind: 'limitReached',
    });
  });

  it('gives each repertoire its own number less the variations started in it (R-269)', () => {
    const day = dayOf(
      data({
        allowance: allowance({
          startedToday: [['r1', 1]],
          ownVariationsPerDay: [['r1', 3]],
        }),
      }),
    );
    expect(allowanceLeft(day.allowance, 'r1')).toBe(2);
    expect(allowanceLeft(day.allowance, 'r2')).toBe(1);
  });

  it('plans no learned or skipped move again', () => {
    const keys = newKeys(learnLines(dayOf(data({ tracked: [D4] }))));
    expect(keys).not.toContain(D4);
    expect(new Set(keys)).toEqual(
      new Set(
        variationOwnKeys(london, LONDON_VARIATION).filter((k) => k !== D4),
      ),
    );
  });

  it('learns only the next repertoire that may learn a variation, unscoped (R-239, R-273)', () => {
    const fresh = learnLines(dayOf(data({ mode: 'learn' })));
    expect(new Set(fresh.map((l) => l.repertoireId))).toEqual(new Set(['r1']));
    const londonDone = dayOf(
      data({
        mode: 'learn',
        allowance: allowance({ startedToday: [['r1', 1]] }),
      }),
    );
    expect(new Set(learnLines(londonDone).map((l) => l.repertoireId))).toEqual(
      new Set(['r2']),
    );
  });
});

describe('a snapshot with a focus (R-272)', () => {
  it('learns only the variation the page names', () => {
    const variationId = london.variations[0]?.id ?? '';
    const day = dayOf(
      data({ mode: 'learn', focus: { repertoireId: 'r1', variationId } }),
    );
    expect(day.focus).toEqual({ repertoireId: 'r1', variationId });
    const lines = learnLines(day);
    expect(lines.length).toBeGreaterThan(0);
    expect(new Set(lines.map((l) => l.repertoireId))).toEqual(new Set(['r1']));
  });

  it('learns nothing in a variation the repertoire does not have', () => {
    const day = dayOf(
      data({
        mode: 'learn',
        focus: { repertoireId: 'r1', variationId: 'missing' },
      }),
    );
    expect(learnLines(day)).toEqual([]);
    expect(startState(day, 'learn', NOW)).toEqual({ kind: 'nothingLeft' });
  });

  it('learns every repertoire without one', () => {
    expect(dayOf(data({ mode: 'learn' })).focus).toBeUndefined();
  });
});

describe('the moves entered by "I know this" (R-58, #383)', () => {
  it('reach the day, so a known move counts as skipped, a learned one as learned', () => {
    const later = (key: string) => reviewDue(key, LATER);
    const day = dayOf(
      data({
        entries: data().entries.slice(0, 1),
        reviews: LONDON_KEYS.map(later),
        tracked: LONDON_KEYS,
        knownWithoutLearning: [D4],
      }),
    );
    expect(day.knownWithoutLearning).toEqual(new Set([D4]));
    const [row] = todayRows(day, NOW);
    expect(row?.standing.counts).toMatchObject({
      skipped: 1,
      learned: LONDON_KEYS.length - 1,
    });
  });
});

describe('a snapshot caught up with the browser’s queue (#330 decision 2)', () => {
  it('does not teach again a move learned on an earlier page whose result is still queued', () => {
    const fresh = data({ mode: 'learn' });
    expect(newKeys(learnLines(dayOf(fresh)))).toContain(D4);
    const caught = dayOf({
      ...fresh,
      queued: [
        { key: D4, repertoireId: 'r1', variationId: LONDON_VARIATION, at: NOW },
      ],
    });
    expect(caught.tracked.has(D4)).toBe(true);
    expect(newKeys(learnLines(caught))).not.toContain(D4);
    expect(caught.allowance.startedToday).toEqual(new Map([['r1', 1]]));
    expect(caught.openVariations).toEqual(new Map([['r1', LONDON_VARIATION]]));
  });

  it('counts toward today only a queued move learned since the day began', () => {
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    const caught = dayOf(
      data({
        queued: [
          {
            key: D4,
            repertoireId: 'r1',
            variationId: LONDON_VARIATION,
            at: yesterday,
          },
        ],
      }),
    );
    expect(caught.tracked.has(D4)).toBe(true);
    expect(startedTodayIn(caught.allowance, 'r1')).toBe(0);
  });
});
