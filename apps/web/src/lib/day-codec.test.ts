// The training day as plain data and back: every field survives the round
// trip, the encoding holds no Map or Set, and one repertoire's narrowed
// encoding learns as the whole day learns that repertoire.
import {
  allowanceOf,
  chapterLearnStates,
  dailyLimit,
  learnChapterOf,
  learnStart,
  moveKey,
  playerKeys,
  START_KEY,
  startedTodayIn,
  startReview,
  toLearnCount,
  type LearnDay,
  type LearnFocus,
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
  encodeRepertoireLearn,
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

describe('one repertoire’s learning, narrowed for its page (R-269, R-270, R-272)', () => {
  const LONDON_ONLY: TrainingRepertoire = REPERTOIRES[0] ?? {
    id: 'r1',
    graph: london,
    active: true,
  };
  const chapterId = london.chapters[0]?.id ?? '';

  /** The narrowed encoding decoded, with `focus` on it as the page adds one. */
  const pageDay = (day: LearnDay, focus?: LearnFocus): LearnDay => ({
    ...decodeLearnDay(encodeRepertoireLearn(day, LONDON_ONLY), [LONDON_ONLY]),
    ...(focus === undefined ? {} : { focus }),
  });

  /** The whole day narrowed to the London, with `focus` on it. */
  const wholeDay = (day: LearnDay, focus?: LearnFocus): LearnDay => ({
    ...day,
    repertoires: [LONDON_ONLY],
    ...(focus === undefined ? {} : { focus }),
  });

  it('sends only this repertoire’s tracked moves, its own counts and its open chapter', () => {
    expect(encodeRepertoireLearn(RICH, LONDON_ONLY)).toEqual({
      tracked: LONDON_KEYS.slice(0, 3),
      allowance: {
        chaptersPerDay: 2,
        ownChaptersPerDay: [['r1', 3]],
        startedToday: [['r1', 1]],
      },
      openChapters: [['r1', LONDON_CHAPTER]],
    });
  });

  it('leaves out an own number, count or open chapter the repertoire does not have', () => {
    const day: LearnDay = {
      ...RICH,
      allowance: allowanceOf({ chaptersPerDay: 2, own: [['r2', 0]] }),
      openChapters: new Map([['r2', 'c1']]),
    };
    const sent = encodeRepertoireLearn(day, LONDON_ONLY);
    expect(sent.allowance).toEqual({
      chaptersPerDay: 2,
      ownChaptersPerDay: [],
      startedToday: [],
    });
    expect(sent.openChapters).toEqual([]);
  });

  it.each([
    ['the whole repertoire', undefined],
    ['one chapter', { repertoireId: 'r1', chapterId }],
    ['a chapter it does not have', { repertoireId: 'r1', chapterId: 'x' }],
  ])('learns %s as the whole day does', (_, focus) => {
    for (const day of [RICH, EMPTY]) {
      const page = pageDay(day, focus);
      const whole = wholeDay(day, focus);
      expect(toLearnCount(page)).toBe(toLearnCount(whole));
      expect(learnStart(page)).toEqual(learnStart(whole));
      expect(learnChapterOf(page, 'r1')).toBe(learnChapterOf(whole, 'r1'));
      expect(chapterLearnStates(page, 'r1')).toEqual(
        chapterLearnStates(whole, 'r1'),
      );
      expect(dailyLimit(page.allowance, 'r1')).toBe(
        dailyLimit(whole.allowance, 'r1'),
      );
      expect(startedTodayIn(page.allowance, 'r1')).toBe(
        startedTodayIn(whole.allowance, 'r1'),
      );
    }
  });

  it('says the limit is reached as the whole day does', () => {
    const spent: LearnDay = {
      ...RICH,
      allowance: allowanceOf({ chaptersPerDay: 1, started: [['r1', 1]] }),
      openChapters: new Map(),
    };
    expect(learnStart(pageDay(spent))).toEqual({ kind: 'limitReached' });
    expect(toLearnCount(pageDay(spent))).toBe(0);
  });
});
