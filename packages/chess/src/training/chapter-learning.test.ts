/**
 * Chapter learning (R-269, R-270, R-271): one chapter of a repertoire in
 * progress at a time, a start uses a chapter of the day's limit, a
 * transposition never starts or locks a chapter, and coach edits complete a
 * chapter but never reopen one. A training day reads these through
 * `chapterStates`, so the rules are asserted there.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph, Side } from '../repertoire/graph';
import {
  CHAPTER_REFUSALS,
  chapterOpenedBy,
  chapterOpeningKeys,
  chapterOwnKeys,
  chapterStates,
  completedOpenChapters,
  isChapterComplete,
  type ChapterFacts,
} from './chapter-learning';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Chapter 1 and chapter 2 share 1. e4 e5 2. Nf3 Nc6 3. Bc4.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [first = '', second = ''] = italian.chapters.map((c) => c.id);
const R = 'rep-1';
const none = new Set<string>();

/** The Italian on a day: nothing tracked, nothing open, one start left. */
const day = (over: Partial<ChapterFacts> = {}) =>
  chapterStates({
    graph: italian,
    repertoireId: R,
    tracked: none,
    open: new Map<string, string>(),
    startsLeft: 1,
    ...over,
  });

/** Every own move of every chapter of `g`, each once. */
const allKeys = (g: RepertoireGraph): string[] => [
  ...new Set(g.chapters.flatMap((c) => chapterOwnKeys(g, c.id))),
];

/** The chapter's own moves not in `tracked`, in line order. */
const untracked = (
  g: RepertoireGraph,
  chapterId: string,
  tracked: ReadonlySet<string>,
): string[] => chapterOwnKeys(g, chapterId).filter((key) => !tracked.has(key));

/** The chapters a day continues: the one in progress, if any. */
const continuing = (chapters: ReturnType<typeof chapterStates>): string[] =>
  [...chapters.states]
    .filter(([, s]) => s.ok && s.value.kind === 'continue')
    .map(([id]) => id);

/** The chapters a day may learn now. */
const learnable = (chapters: ReturnType<typeof chapterStates>): string[] =>
  [...chapters.states].filter(([, s]) => s.ok).map(([id]) => id);

describe('isChapterComplete', () => {
  it('is false while the chapter has an untracked own move', () => {
    const allButLast = new Set(chapterOwnKeys(italian, first).slice(0, 3));
    expect(isChapterComplete(italian, first, none)).toBe(false);
    expect(isChapterComplete(italian, first, allButLast)).toBe(false);
  });

  it('is true once every own move is tracked, through any chapter', () => {
    const all = new Set(allKeys(italian));
    expect(isChapterComplete(italian, first, all)).toBe(true);
    expect(isChapterComplete(italian, second, all)).toBe(true);
  });

  it('is true for a chapter the graph does not hold', () => {
    expect(isChapterComplete(italian, 'gone', none)).toBe(true);
  });
});

describe('chapterStates: the chapter in progress (R-270, R-271)', () => {
  it('continues the open chapter while it has untracked moves', () => {
    const chapters = day({ open: new Map([[R, first]]) });
    expect(continuing(chapters)).toEqual([first]);
    expect(chapters.toLearn).toBe(first);
  });

  it('holds none once the open chapter has nothing untracked (R-271)', () => {
    const all = new Set(chapterOwnKeys(italian, first));
    const chapters = day({ open: new Map([[R, first]]), tracked: all });
    expect(continuing(chapters)).toEqual([]);
    expect(chapters.states.get(second)).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
  });

  it('holds none when the open chapter no longer exists', () => {
    const chapters = day({ open: new Map([[R, 'gone']]) });
    expect(continuing(chapters)).toEqual([]);
    expect(learnable(chapters)).toEqual([first, second]);
  });

  it('reads only the open chapter of its own repertoire', () => {
    const chapters = day({ open: new Map([['rep-2', first]]) });
    expect(continuing(chapters)).toEqual([]);
    expect(learnable(chapters)).toEqual([first, second]);
  });

  it('holds none without an open chapter, whatever is tracked (transposition)', () => {
    const shared = new Set(chapterOwnKeys(italian, second).slice(0, 3));
    const chapters = day({ tracked: shared });
    expect(continuing(chapters)).toEqual([]);
    expect(learnable(chapters)).toEqual([first, second]);
  });
});

describe('chapterStates: whether each chapter may be learned', () => {
  it('starts a chapter when nothing is in progress and starts are left', () => {
    expect(day().states.get(first)).toEqual({
      ok: true,
      value: { kind: 'start', count: 4 },
    });
  });

  it('counts only the chapter untracked moves', () => {
    const shared = new Set(chapterOwnKeys(italian, first));
    expect(day({ tracked: shared }).states.get(second)).toEqual({
      ok: true,
      value: { kind: 'start', count: 1 },
    });
  });

  it('continues the chapter in progress even with no starts left', () => {
    const open = new Map([[R, first]]);
    expect(day({ open, startsLeft: 0 }).states.get(first)).toEqual({
      ok: true,
      value: { kind: 'continue', count: 4 },
    });
  });

  it('refuses another chapter while one is in progress (R-270)', () => {
    const open = new Map([[R, first]]);
    expect(day({ open }).states.get(second)).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.inProgress, chapterId: first },
    });
  });

  it('refuses a start once the day has no starts left (R-269)', () => {
    expect(day({ startsLeft: 0 }).states.get(first)).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.noneLeftToday },
    });
  });

  it('starts with exactly one start left', () => {
    expect(day({ startsLeft: 1 }).states.get(first)?.ok).toBe(true);
    expect(day({ startsLeft: -1 }).states.get(first)?.ok).toBe(false);
  });

  it('refuses a chapter with nothing new before anything else', () => {
    const all = new Set(chapterOwnKeys(italian, first));
    const open = new Map([[R, second]]);
    expect(
      day({ tracked: all, open, startsLeft: 0 }).states.get(first),
    ).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.nothingNew },
    });
  });

  it('holds a state for each chapter in chapter order, none for others', () => {
    const { states } = day();
    expect([...states.keys()]).toEqual([first, second]);
    expect(states.get('gone')).toBeUndefined();
  });

  it('never lets two chapters be learnable while one is in progress', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 5 }),
        (openFirst, startsLeft) => {
          const open = new Map([[R, openFirst ? first : second]]);
          expect(learnable(day({ open, startsLeft }))).toHaveLength(1);
        },
      ),
    );
  });

  it('holds no chapter for a graph without chapters', () => {
    const empty: RepertoireGraph = { side: 'white', chapters: [], moves: [] };
    expect(day({ graph: empty, open: new Map([[R, 'gone']]) })).toEqual({
      states: new Map(),
      toLearn: null,
    });
  });
});

describe('chapterStates: the chapter to learn (R-273)', () => {
  it('is the chapter in progress first', () => {
    expect(day({ open: new Map([[R, second]]) }).toLearn).toBe(second);
  });

  it('is the first chapter in order with untracked moves otherwise', () => {
    const done = new Set(chapterOwnKeys(italian, first));
    expect(day().toLearn).toBe(first);
    expect(day({ tracked: done }).toLearn).toBe(second);
  });

  it('is none when every chapter is tracked', () => {
    expect(day({ tracked: new Set(allKeys(italian)) }).toLearn).toBeNull();
  });
});

// Three chapters: the Ruy Lopez, a Ruy Lopez reached by 1. Nf3 (3. Bb5 is
// the same move from the same position, a transposition) and the Scotch.
const ruy = graph(
  [
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *',
    '1. Nf3 Nc6 2. e4 e5 3. Bb5 Nf6 4. O-O *',
    '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 *',
  ].join('\n\n'),
  'white',
);
const ruyIds = ruy.chapters.map((c) => c.id);
const ruyKeys = allKeys(ruy);
const openChapter = fc.constantFrom<string | null>(null, 'gone', ...ruyIds);
const openOf = (chapterId: string | null): Map<string, string> =>
  new Map(chapterId === null ? [] : [[R, chapterId]]);
const ruyDay = (over: Partial<ChapterFacts> = {}) =>
  day({ graph: ruy, ...over });

describe('chapter learning properties', () => {
  it('holds at most one chapter in progress per repertoire (R-270)', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openChapter,
        fc.integer({ min: 0, max: 3 }),
        (keys, chapterId, startsLeft) => {
          const tracked = new Set(keys);
          const chapters = ruyDay({
            tracked,
            open: openOf(chapterId),
            startsLeft,
          });
          const current = continuing(chapters);
          const inOpen =
            chapterId !== null &&
            ruyIds.includes(chapterId) &&
            !isChapterComplete(ruy, chapterId, tracked);
          expect(current).toEqual(inOpen ? [chapterId] : []);
          expect(!inOpen || learnable(chapters).length === 1).toBe(true);
        },
      ),
    );
  });

  it('never starts more chapters in a day than its limit (R-269)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.array(
          fc.record({
            chapter: fc.constantFrom(...ruyIds),
            moves: fc.integer({ min: 0, max: 4 }),
          }),
          { maxLength: 12 },
        ),
        (limit, attempts) => {
          const tracked = new Set<string>();
          const open = new Map<string, string>();
          let starts = 0;
          for (const { chapter, moves } of attempts) {
            const state = ruyDay({
              tracked,
              open,
              startsLeft: limit - starts,
            }).states.get(chapter);
            if (state?.ok !== true) continue;
            if (state.value.kind === 'start') {
              starts += 1;
              open.set(R, chapter);
            }
            for (const key of untracked(ruy, chapter, tracked).slice(0, moves))
              tracked.add(key);
          }
          expect(starts).toBeLessThanOrEqual(limit);
        },
      ),
    );
  });

  it('never starts or locks a chapter through a transposition (R-270)', () => {
    fc.assert(
      fc.property(fc.subarray(ruyKeys), (keys) => {
        const tracked = new Set(keys);
        const { states } = ruyDay({ tracked });
        for (const id of ruyIds) {
          const state = states.get(id);
          const fresh = untracked(ruy, id, tracked).length > 0;
          const kind = state?.ok === true ? state.value.kind : 'refused';
          expect(kind).toBe(fresh ? 'start' : 'refused');
        }
      }),
    );
  });

  it('lets a transposed move complete the open chapter (R-270)', () => {
    const [ruyLopez = '', byNf3 = ''] = ruyIds;
    const ownByNf3 = chapterOwnKeys(ruy, byNf3);
    const viaRuy = new Set(chapterOwnKeys(ruy, ruyLopez));
    const rest = ownByNf3.filter((key) => !viaRuy.has(key));
    expect(rest.length).toBeLessThan(ownByNf3.length);
    const tracked = new Set([...viaRuy, ...rest]);
    const chapters = ruyDay({ open: openOf(byNf3), tracked });
    expect(continuing(chapters)).toEqual([]);
    expect(chapters.states.get(byNf3)).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.nothingNew },
    });
  });
});

// A coach edit: chapter 1 gains (or loses) the variation 3... d6 4. d4 (a
// position has one own answer, so an edit adds an opponent move and its answer).
const narrow = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const wide = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... d6 4. d4) 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [edited = '', other = ''] = narrow.chapters.map((c) => c.id);

describe('coach edits (R-271)', () => {
  it('adding moves to a completed chapter leaves it complete', () => {
    fc.assert(
      fc.property(
        fc.subarray(allKeys(wide)),
        fc.constantFrom<string | null>(null, other),
        fc.integer({ min: 0, max: 3 }),
        (extra, openId, startsLeft) => {
          const tracked = new Set([
            ...chapterOwnKeys(narrow, edited),
            ...extra,
          ]);
          const chapters = day({
            graph: wide,
            tracked,
            open: openOf(openId),
            startsLeft,
          });
          expect(continuing(chapters)).not.toContain(edited);
          const state = chapters.states.get(edited);
          expect(state?.ok === true && state.value.kind === 'continue').toBe(
            false,
          );
        },
      ),
    );
  });

  it('a completed chapter with new moves starts again with a chapter of the day', () => {
    const tracked = new Set(chapterOwnKeys(narrow, edited));
    const learn = (startsLeft: number) =>
      day({ graph: wide, tracked, startsLeft }).states.get(edited);
    expect(learn(1)).toEqual({ ok: true, value: { kind: 'start', count: 1 } });
    expect(learn(0)).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.noneLeftToday },
    });
  });

  it('removing the last untracked moves completes the chapter', () => {
    fc.assert(
      fc.property(fc.subarray(allKeys(narrow)), (extra) => {
        const tracked = new Set([...chapterOwnKeys(narrow, edited), ...extra]);
        const open = openOf(edited);
        expect(continuing(day({ graph: wide, open, tracked }))).toEqual([
          edited,
        ]);
        const after = day({ graph: narrow, open, tracked });
        expect(continuing(after)).toEqual([]);
        const fresh = untracked(narrow, other, tracked).length > 0;
        expect(after.states.get(other)?.ok).toBe(fresh);
      }),
    );
  });
});

describe('chapterOwnKeys', () => {
  it("is the chapter's own moves, each once, in line order", () => {
    const own = chapterOwnKeys(italian, first);
    expect(own).toHaveLength(4);
    expect(new Set(own).size).toBe(4);
    expect(chapterOwnKeys(italian, second).slice(0, 3)).toEqual(
      own.slice(0, 3),
    );
  });

  it('is empty for a chapter the graph does not hold', () => {
    expect(chapterOwnKeys(italian, 'gone')).toEqual([]);
  });
});

describe('chapterOpenedBy: what a learned move opens and closes (R-270)', () => {
  const [e4 = '', , , c3 = ''] = chapterOwnKeys(italian, first);
  const d3 = chapterOwnKeys(italian, second).at(-1) ?? '';
  const NOTHING = { start: null, close: null };
  const learned = (over: Partial<Parameters<typeof chapterOpenedBy>[0]> = {}) =>
    chapterOpenedBy({
      graph: italian,
      repertoireId: R,
      open: new Map(),
      tracked: new Set([e4]),
      chapterId: first,
      moveKey: e4,
      ...over,
    });

  it('opens its chapter when nothing is open', () => {
    expect(learned()).toEqual({ start: first, close: null });
  });

  it('opens nothing when its chapter is already open', () => {
    expect(learned({ open: openOf(first) })).toEqual(NOTHING);
  });

  it('opens nothing for a chapter that does not hold the move', () => {
    expect(learned({ chapterId: second, moveKey: c3 })).toEqual(NOTHING);
    expect(learned({ chapterId: 'gone' })).toEqual(NOTHING);
  });

  it('opens nothing while another chapter of the repertoire is in progress', () => {
    const open = openOf(first);
    const tracked = new Set([e4, d3]);
    expect(learned({ open, chapterId: second, moveKey: d3, tracked })).toEqual(
      NOTHING,
    );
  });

  it('closes a complete open chapter and opens its own', () => {
    const open = openOf(first);
    const tracked = new Set([...chapterOwnKeys(italian, first), d3]);
    expect(learned({ open, chapterId: second, moveKey: d3, tracked })).toEqual({
      start: second,
      close: first,
    });
  });

  it("ignores another repertoire's open chapter", () => {
    expect(learned({ open: new Map([['rep-2', second]]) })).toEqual({
      start: first,
      close: null,
    });
  });

  it('agrees with chapterStates on whether the open chapter is in progress', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        fc.constantFrom('gone', ...ruyIds),
        fc.constantFrom(...ruyIds),
        (keys, openId, chapterId) => {
          fc.pre(openId !== chapterId);
          const moveKey = chapterOwnKeys(ruy, chapterId)[0] ?? '';
          const tracked = new Set([...keys, moveKey]);
          const open = openOf(openId);
          const opening = chapterOpenedBy({
            graph: ruy,
            repertoireId: R,
            open,
            tracked,
            chapterId,
            moveKey,
          });
          const locked = continuing(ruyDay({ open, tracked })).length > 0;
          expect(opening).toEqual(
            locked ? NOTHING : { start: chapterId, close: openId },
          );
        },
      ),
    );
  });
});

describe('chapterOpeningKeys: the tracked keys chapterOpenedBy reads', () => {
  it('is none when nothing of the repertoire is open', () => {
    expect(chapterOpeningKeys(italian, R, new Map(), first)).toEqual([]);
    const elsewhere = new Map([['rep-2', second]]);
    expect(chapterOpeningKeys(italian, R, elsewhere, first)).toEqual([]);
  });

  it("is none when the move's own chapter is the open one", () => {
    expect(chapterOpeningKeys(italian, R, openOf(first), first)).toEqual([]);
  });

  it("is the open chapter's own keys when another chapter is open", () => {
    expect(chapterOpeningKeys(italian, R, openOf(first), second)).toEqual(
      chapterOwnKeys(italian, first),
    );
  });

  it('is enough: chapterOpenedBy answers the same from those keys alone', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openChapter,
        fc.constantFrom(...ruyIds),
        fc.constantFrom(...ruyKeys),
        (keys, openId, chapterId, moveKey) => {
          const tracked = new Set([...keys, moveKey]);
          const open = openOf(openId);
          const needed = new Set(
            chapterOpeningKeys(ruy, R, open, chapterId).filter((k) =>
              tracked.has(k),
            ),
          );
          const base = {
            graph: ruy,
            repertoireId: R,
            open,
            chapterId,
            moveKey,
          };
          expect(chapterOpenedBy({ ...base, tracked: needed })).toEqual(
            chapterOpenedBy({ ...base, tracked }),
          );
        },
      ),
    );
  });
});

describe('completedOpenChapters: open chapters tracking completed (R-270, R-271)', () => {
  const graphs = new Map([
    [R, italian],
    ['rep-2', ruy],
  ]);
  const graphOf = (id: string) => graphs.get(id);

  it('names each repertoire whose open chapter has no untracked move', () => {
    const tracked = new Set(chapterOwnKeys(italian, first));
    const open = new Map([
      [R, first],
      ['rep-2', ruyIds[0] ?? ''],
    ]);
    expect(completedOpenChapters(open, graphOf, tracked)).toEqual([R]);
  });

  it('names a repertoire whose open chapter the graph no longer holds', () => {
    expect(completedOpenChapters(openOf('gone'), graphOf, none)).toEqual([R]);
  });

  it('leaves a repertoire whose graph is unknown', () => {
    const open = new Map([['rep-3', first]]);
    expect(completedOpenChapters(open, graphOf, none)).toEqual([]);
  });

  it('names exactly the open chapters chapterStates no longer continues', () => {
    fc.assert(
      fc.property(fc.subarray(ruyKeys), openChapter, (keys, chapterId) => {
        const tracked = new Set(keys);
        const open = openOf(chapterId);
        const done = completedOpenChapters(open, () => ruy, tracked);
        const closes =
          chapterId !== null &&
          continuing(ruyDay({ open, tracked })).length === 0;
        expect(done).toEqual(closes ? [R] : []);
      }),
    );
  });
});
