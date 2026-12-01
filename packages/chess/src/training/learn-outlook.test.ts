import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import {
  playerKeys,
  type RepertoireGraph,
  type Side,
} from '../repertoire/graph';
import { allowanceLeft, allowanceOf } from './allowance';
import {
  canLearn,
  CHAPTER_REFUSALS,
  chapterToLearn,
  untrackedIn,
} from './chapter-learning';
import { learnPlan, type LearnFocus } from './learn-plan';
import {
  chapterLearnStates,
  learnChapterOf,
  learnLines,
  learnOutlook,
  learnStart,
  newKeys,
  nextLearnRepertoire,
  repertoireLearn,
  repertoireToLearn,
  toLearnCount,
  type LearnDay,
} from './learn-outlook';
import type { TrainingRepertoire } from './scope';
import { todayRows } from './today-rows';
import { withLearned, type TrainingDay } from './training-day';

const NOW = new Date('2026-11-29T08:00:00Z');

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Two chapters sharing 1. e4 e5 2. Nf3 Nc6 3. Bc4, and a side line.
const italian = graph(
  '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [ONE = '', TWO = ''] = italian.chapters.map((c) => c.id);
// One chapter of twelve White moves: more than the old ten a day.
const queens = graph(
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 *',
  'white',
);
// 1. c4 e6 2. d4 Nf6 reaches the position of 1. d4 Nf6 2. c4 e6: both
// repertoires hold 3. Nc3.
const transposing = graph('1. d4 Nf6 2. c4 e6 3. Nc3 *', 'white');
const transposed = graph('1. c4 e6 2. d4 Nf6 3. Nc3 *', 'white');
const caroKann = graph('1. e4 c6 2. d4 d5 3. e5 Bf5 *', 'black');

const GRAPHS: Readonly<Record<string, RepertoireGraph>> = {
  a: italian,
  t: transposing,
  u: transposed,
  b: caroKann,
};
const IDS = Object.keys(GRAPHS);
const ALL_KEYS = [
  ...new Set(Object.values(GRAPHS).flatMap((g) => playerKeys(g))),
];
const none = new Set<string>();

const repertoire = (id: string, active = true): TrainingRepertoire => ({
  id,
  graph: GRAPHS[id] ?? queens,
  active,
});

/** `a` then `b`, nothing learned, one chapter a day, nothing open. */
const BASE: TrainingDay = {
  repertoires: [repertoire('a'), repertoire('b')],
  reviews: new Map(),
  tracked: new Set(),
  knownWithoutLearning: new Set(),
  allowance: allowanceOf({ chaptersPerDay: 1 }),
  openChapters: new Map(),
  limits: { reviews: 20 },
};

/** `BASE` over the Italian alone, with `over` on top. */
const italianDay = (over: Partial<LearnDay> = {}): LearnDay => ({
  ...BASE,
  repertoires: [repertoire('a')],
  ...over,
});

describe('learning one chapter (R-269, R-270)', () => {
  it('teaches the first chapter whole when nothing is open and a start is left', () => {
    const d = italianDay();
    expect(learnStart(d)).toEqual({ kind: 'drill' });
    expect(learnLines(d).every((l) => l.chapterId === ONE)).toBe(true);
    expect(new Set(newKeys(learnLines(d)))).toEqual(
      new Set(untrackedIn(italian, ONE, none)),
    );
    expect(toLearnCount(d)).toBe(untrackedIn(italian, ONE, none).length);
  });

  it('has no daily cut, even above the old ten moves', () => {
    const d: LearnDay = { ...BASE, repertoires: [repertoire('q')] };
    expect(toLearnCount(d)).toBe(12);
    expect(repertoireToLearn(d, 'q')).toBe(12);
  });

  it('refuses a focus on another chapter while one is in progress', () => {
    const d = italianDay({
      openChapters: new Map([['a', ONE]]),
      focus: { repertoireId: 'a', chapterId: TWO },
    });
    expect(learnStart(d)).toEqual({
      kind: 'chapterInProgress',
      chapterId: ONE,
    });
    expect(learnLines(d)).toEqual([]);
    expect(nextLearnRepertoire(d)).toBeNull();
  });

  it('is limit reached with no start left and nothing open', () => {
    const d = italianDay({
      allowance: allowanceOf({ chaptersPerDay: 1, started: [['a', 1]] }),
    });
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
    expect(repertoireLearn(d, 'a')).toEqual({ kind: 'limitReached' });
    expect(learnLines(d)).toEqual([]);
  });

  it('continues the open chapter with no start left', () => {
    const d = italianDay({
      allowance: allowanceOf({ chaptersPerDay: 1, started: [['a', 1]] }),
      openChapters: new Map([['a', TWO]]),
    });
    expect(learnStart(d)).toEqual({ kind: 'drill' });
    expect(learnLines(d).map((l) => l.chapterId)).toEqual([TWO]);
    expect(learnChapterOf(d, 'a')).toBe(TWO);
  });

  it('has nothing left once every move is tracked', () => {
    const d = italianDay({ tracked: new Set(playerKeys(italian)) });
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(learnChapterOf(d, 'a')).toBeNull();
    expect(repertoireToLearn(d, 'a')).toBe(0);
  });

  it('has nothing left for a focus on a chapter the repertoire does not hold', () => {
    const d = italianDay({ focus: { repertoireId: 'a', chapterId: 'gone' } });
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(learnChapterOf(d, 'a')).toBe('gone');
  });

  it('lets a chapter start whose moves were tracked through another (R-270)', () => {
    const viaOne = new Set(untrackedIn(italian, ONE, none));
    const d = italianDay({ tracked: viaOne });
    expect(chapterLearnStates(d, 'a')[TWO]).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
    expect(learnChapterOf(d, 'a')).toBe(TWO);
  });
});

describe('the next repertoire to learn (R-145, R-273)', () => {
  it('skips a repertoire with no start left and nothing open', () => {
    const d: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ chaptersPerDay: 1, started: [['a', 1]] }),
    };
    expect(nextLearnRepertoire(d)).toBe('b');
    expect(learnLines(d).map((l) => l.repertoireId)).toEqual(['b']);
    expect(learnStart(d)).toEqual({ kind: 'drill' });
  });

  it('picks the first in learn order when both may start', () => {
    expect(nextLearnRepertoire(BASE)).toBe('a');
  });

  it('skips a paused repertoire and one set to 0', () => {
    const paused: LearnDay = {
      ...BASE,
      repertoires: [repertoire('a', false), repertoire('b')],
    };
    expect(nextLearnRepertoire(paused)).toBe('b');
    const zero: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ chaptersPerDay: 1, own: [['a', 0]] }),
    };
    expect(nextLearnRepertoire(zero)).toBe('b');
  });

  it('is limit reached when every repertoire with moves used its starts', () => {
    const d: LearnDay = {
      ...BASE,
      allowance: allowanceOf({ chaptersPerDay: 0 }),
    };
    expect(nextLearnRepertoire(d)).toBeNull();
    expect(learnStart(d)).toEqual({ kind: 'limitReached' });
    expect(toLearnCount(d)).toBe(0);
  });
});

describe('chapterLearnStates (R-270, R-275)', () => {
  it('continues the open chapter and refuses the others, naming it', () => {
    const d = italianDay({ openChapters: new Map([['a', ONE]]) });
    expect(chapterLearnStates(d, 'a')).toEqual({
      [ONE]: {
        ok: true,
        value: {
          kind: 'continue',
          count: untrackedIn(italian, ONE, none).length,
        },
      },
      [TWO]: {
        ok: false,
        refusal: { reason: CHAPTER_REFUSALS.inProgress, chapterId: ONE },
      },
    });
  });

  it('is empty for a paused repertoire and one the day does not hold', () => {
    const d = italianDay({ repertoires: [repertoire('a', false)] });
    expect(chapterLearnStates(d, 'a')).toEqual({});
    expect(chapterLearnStates(BASE, 'nope')).toEqual({});
  });
});

/** One repertoire's part of a day: paused or not, its own number, its starts, its open chapter. */
const part = fc.record({
  active: fc.boolean(),
  own: fc.option(fc.nat(2)),
  started: fc.nat(2),
  open: fc.option(fc.constantFrom('first', 'second', 'gone')),
});

/** The id of the chapter `which` names in `id`'s graph. */
const chapterOf = (id: string, which: string): string => {
  const chapters = (GRAPHS[id] ?? queens).chapters;
  if (which === 'first') return chapters[0]?.id ?? 'gone';
  if (which === 'second') return chapters[1]?.id ?? 'gone';
  return which;
};

/** A day over the four repertoires in learn order, without a focus. */
const unfocusedDay = fc
  .record({
    parts: fc.tuple(part, part, part, part),
    chaptersPerDay: fc.nat(2),
    tracked: fc.subarray(ALL_KEYS),
  })
  .map(({ parts, chaptersPerDay, tracked }): TrainingDay => {
    const own: [string, number][] = [];
    const started: [string, number][] = [];
    const open = new Map<string, string>();
    parts.forEach((p, i) => {
      const id = IDS[i] ?? '';
      if (p.own !== null) own.push([id, p.own]);
      started.push([id, p.started]);
      if (p.open !== null) open.set(id, chapterOf(id, p.open));
    });
    return {
      ...BASE,
      repertoires: parts.map((p, i) => repertoire(IDS[i] ?? '', p.active)),
      tracked: new Set(tracked),
      allowance: allowanceOf({ chaptersPerDay, own, started }),
      openChapters: open,
    };
  });

/** A focus on a repertoire or chapter that may not exist. */
const focusArb: fc.Arbitrary<LearnFocus> = fc
  .record({
    repertoireId: fc.constantFrom(...IDS, 'nope'),
    chapter: fc.constantFrom('first', 'second', 'gone'),
  })
  .map(({ repertoireId, chapter }) => ({
    repertoireId,
    chapterId: chapterOf(repertoireId, chapter),
  }));

const focusedDay = fc
  .tuple(unfocusedDay, focusArb)
  .map(([d, focus]): TrainingDay => ({ ...d, focus }));

const anyDay = fc.oneof(unfocusedDay, focusedDay);

/** The chapter `d` would teach in `r`: its focus there, else chapterToLearn. */
const expectedChapter = (d: LearnDay, r: TrainingRepertoire): string | null =>
  d.focus?.repertoireId === r.id
    ? d.focus.chapterId
    : chapterToLearn(r.graph, r.id, d.openChapters, d.tracked);

describe('learnOutlook: each repertoire alone', () => {
  it('answers each chapter as canLearn, and teaches the chapter it would learn', () => {
    fc.assert(
      fc.property(anyDay, (d) => {
        for (const r of d.repertoires) {
          const states = chapterLearnStates(d, r.id);
          const facts = {
            graph: r.graph,
            repertoireId: r.id,
            tracked: d.tracked,
            open: d.openChapters,
            startsLeft: allowanceLeft(d.allowance, r.id),
          };
          const expected = r.active
            ? Object.fromEntries(
                r.graph.chapters.map((c) => [
                  c.id,
                  canLearn({ ...facts, chapterId: c.id }),
                ]),
              )
            : {};
          expect(states).toEqual(expected);
          const chapterId = r.active ? expectedChapter(d, r) : null;
          expect(learnChapterOf(d, r.id)).toBe(chapterId);
          const drills = repertoireLearn(d, r.id).kind === 'drill';
          expect(repertoireToLearn(d, r.id) > 0).toBe(drills);
          const taught =
            drills && chapterId !== null
              ? newKeys(learnPlan(r, d.tracked, chapterId)).length
              : 0;
          expect(repertoireToLearn(d, r.id)).toBe(taught);
        }
      }),
    );
  });
});

describe('learnOutlook: an unscoped session (R-239, R-273)', () => {
  it('the hero, the first row that can learn and the session agree', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const next = nextLearnRepertoire(d);
        const drilling = d.repertoires.find(
          (r) => repertoireLearn(d, r.id).kind === 'drill',
        );
        expect(next).toBe(drilling?.id ?? null);
        // No Reviews: Today lists the repertoires in learn order.
        const rows = todayRows(d, NOW);
        expect(rows.find((row) => row.toLearn > 0)?.repertoireId ?? null).toBe(
          next,
        );
        const chapterId = next === null ? null : learnChapterOf(d, next);
        expect(learnLines(d).every((l) => l.chapterId === chapterId)).toBe(
          true,
        );
        expect(toLearnCount(d)).toBe(newKeys(learnLines(d)).length);
      }),
    );
  });

  it('drills, else is limit reached when some repertoire is, else nothing left', () => {
    fc.assert(
      fc.property(unfocusedDay, (d) => {
        const kinds = d.repertoires.map((r) => repertoireLearn(d, r.id).kind);
        const expected = kinds.includes('drill')
          ? 'drill'
          : kinds.includes('limitReached')
            ? 'limitReached'
            : 'nothingLeft';
        expect(learnStart(d)).toEqual({ kind: expected });
      }),
    );
  });
});

describe('learnOutlook: a focused session (R-272)', () => {
  it('teaches only the focus chapter and starts as its repertoire does', () => {
    fc.assert(
      fc.property(focusedDay, (d) => {
        const focus = d.focus;
        if (focus === undefined) throw new Error('a focused day');
        const lines = learnLines(d);
        for (const line of lines) {
          expect(line.repertoireId).toBe(focus.repertoireId);
          expect(line.chapterId).toBe(focus.chapterId);
        }
        expect(learnStart(d)).toEqual(repertoireLearn(d, focus.repertoireId));
        expect(nextLearnRepertoire(d)).toBe(
          lines.length > 0 ? focus.repertoireId : null,
        );
      }),
    );
  });

  it('plans other repertoires unfocused, as their own page would', () => {
    const d: TrainingDay = {
      ...BASE,
      focus: { repertoireId: 'a', chapterId: 'none' },
    };
    expect(learnStart(d)).toEqual({ kind: 'nothingLeft' });
    expect(repertoireLearn(d, 'a')).toEqual({ kind: 'nothingLeft' });
    expect(repertoireLearn(d, 'b')).toEqual({ kind: 'drill' });
  });
});

describe('learnOutlook: once per day', () => {
  it('is the same outlook for the same day', () => {
    expect(learnOutlook(BASE)).toBe(learnOutlook(BASE));
  });

  it('is a new outlook for a day caught up with a learned move', () => {
    const [first = ''] = newKeys(learnLines(BASE));
    const caught = withLearned(
      BASE,
      [{ key: first, repertoireId: 'a', chapterId: ONE, at: NOW }],
      new Date('2026-11-28T22:00:00Z'),
    );
    expect(learnOutlook(caught)).not.toBe(learnOutlook(BASE));
    expect(newKeys(learnLines(caught))).not.toContain(first);
    expect(newKeys(learnLines(BASE))).toContain(first);
    // The chapter it opened continues with the day's one start used.
    expect(learnChapterOf(caught, 'a')).toBe(ONE);
    expect(learnStart(caught)).toEqual({ kind: 'drill' });
  });
});
