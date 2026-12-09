// The snapshot read as chess's training day: each field reaches the rule
// that reads it. The rules themselves are chess's tests (training-day).
import { learnLines, moveKey, START_KEY, startedTodayIn } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import { dayOf } from './training-day';
import type { TrainingData } from './training-data';

const NOW = new Date('2026-10-25T08:00:00Z');
const london = graphOf(LONDON);
const taimanov = graphOf(TAIMANOV, 'black');
/** The London's first move, 1. d4: a White repertoire's own move. */
const D4 = moveKey(START_KEY, 'd4');
const LONDON_VARIATION = london.variations[0]?.id ?? '';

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
    reviewBudget: 20,
    breakEvery: 10,
    now: NOW,
    ...overrides,
  };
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

  it('learns every repertoire without one', () => {
    expect(dayOf(data({ mode: 'learn' })).focus).toBeUndefined();
  });
});

describe('a snapshot caught up with the browser’s queue (#330 decision 2)', () => {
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
