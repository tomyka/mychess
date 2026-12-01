// The training day as plain data and back: every field survives the round
// trip and the encoding holds no Map or Set.
import {
  allowanceOf,
  dailyLimit,
  moveKey,
  playerKeys,
  START_KEY,
  startReview,
  type LearnDay,
  type TrainingDay,
  type TrainingRepertoire,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import {
  decodeAllowance,
  decodeDay,
  decodeLearnDay,
  encodeDay,
  encodeLearnDay,
} from './day-codec';

const NOW = new Date('2026-10-25T08:00:00Z');
const LATER = new Date('2026-10-26T08:00:00Z');
const london = graphOf(LONDON);
const taimanov = graphOf(TAIMANOV, 'black');
const LONDON_KEYS = [...new Set(playerKeys(london))];
const TAIMANOV_KEYS = [...new Set(playerKeys(taimanov))];
const D4 = moveKey(START_KEY, 'd4');
const LONDON_CHAPTER = london.chapters[0]?.id ?? '';

const REPERTOIRES: readonly TrainingRepertoire[] = [
  { id: 'r1', graph: london, active: true },
  { id: 'r2', graph: taimanov, active: false },
];

/** A Review of `key` due at `due`. */
function reviewDue(key: string, due: Date) {
  const review = startReview(key, NOW);
  return { ...review, fsrs: { ...review.fsrs, due } };
}

const TRACKED = [...LONDON_KEYS.slice(0, 3), ...TAIMANOV_KEYS.slice(0, 2)];

/** A day with every field set, in both repertoires. */
const RICH: TrainingDay = {
  repertoires: REPERTOIRES,
  reviews: new Map(
    TRACKED.map((key, i) => [key, reviewDue(key, i % 2 === 0 ? NOW : LATER)]),
  ),
  tracked: new Set(TRACKED),
  knownWithoutLearning: new Set([D4]),
  allowance: allowanceOf({
    chaptersPerDay: 2,
    own: [
      ['r1', 3],
      ['r2', 0],
    ],
    started: [
      ['r1', 1],
      ['r2', 1],
    ],
  }),
  openChapters: new Map([
    ['r1', LONDON_CHAPTER],
    ['r2', 'c1'],
  ]),
  limits: { reviews: 15 },
};

/** A day with nothing tracked, reviewed, started or open. */
const EMPTY: TrainingDay = {
  repertoires: [],
  reviews: new Map(),
  tracked: new Set(),
  knownWithoutLearning: new Set(),
  allowance: allowanceOf({ chaptersPerDay: 1 }),
  openChapters: new Map(),
  limits: { reviews: 20 },
};

/** Whether `value` holds a Map or a Set anywhere: not plain data. */
function holdsCollection(value: unknown): boolean {
  if (value instanceof Map || value instanceof Set) return true;
  if (value === null || typeof value !== 'object') return false;
  return Object.values(value).some(holdsCollection);
}

describe('a training day as plain data and back', () => {
  it.each([
    ['every field set', RICH],
    ['nothing in it', EMPTY],
  ])('decodes to the day it encoded, %s', (_, day) => {
    expect(decodeDay(encodeDay(day), day.repertoires)).toEqual(day);
  });

  it('survives a structured clone, as the page sends it', () => {
    const sent = structuredClone(encodeDay(RICH));
    expect(decodeDay(sent, RICH.repertoires)).toEqual(RICH);
  });

  it('holds no Map or Set: plain data only', () => {
    expect(holdsCollection(encodeDay(RICH))).toBe(false);
    expect(holdsCollection(RICH)).toBe(true);
  });

  it('carries the repertoires and a focus apart: the page has them', () => {
    const encoded = encodeDay({
      ...RICH,
      focus: { repertoireId: 'r1', chapterId: 'c' },
    });
    expect(encoded).not.toHaveProperty('repertoires');
    expect(encoded).not.toHaveProperty('focus');
    expect(decodeDay(encoded, RICH.repertoires)).toEqual(RICH);
  });

  it('decodes the Allowance alone, as a page names a limit', () => {
    const allowance = decodeAllowance(encodeDay(RICH).allowance);
    expect(allowance).toEqual(RICH.allowance);
    expect(dailyLimit(allowance, 'r1')).toBe(3);
  });
});

describe('what learning reads of a day, as plain data and back', () => {
  it('decodes to the learn day it encoded', () => {
    const learn: LearnDay = {
      repertoires: REPERTOIRES,
      tracked: RICH.tracked,
      allowance: RICH.allowance,
      openChapters: RICH.openChapters,
    };
    expect(decodeLearnDay(encodeLearnDay(learn), REPERTOIRES)).toEqual(learn);
    expect(holdsCollection(encodeLearnDay(learn))).toBe(false);
  });

  it('encodes only what learning reads, not the Reviews', () => {
    expect(Object.keys(encodeLearnDay(RICH)).sort()).toEqual([
      'allowance',
      'openChapters',
      'tracked',
    ]);
  });
});
