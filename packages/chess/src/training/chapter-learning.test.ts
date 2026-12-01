/**
 * Chapter learning (R-269, R-270, R-271): one chapter of a repertoire in
 * progress at a time, a start uses a chapter of the day's limit, a
 * transposition never starts or locks a chapter, and coach edits complete a
 * chapter but never reopen one.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph, Side } from '../repertoire/graph';
import {
  canLearn,
  CHAPTER_REFUSALS,
  chapterOpenedBy,
  chapterOpeningKeys,
  chapterOwnKeys,
  chapterStates,
  completedOpenChapters,
  chapterToLearn,
  inProgress,
  isChapterComplete,
  untrackedIn,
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
const [first, second] = italian.chapters.map((c) => c.id);
const R = 'rep-1';
const none = new Set<string>();

const facts = (over: Partial<Parameters<typeof canLearn>[0]> = {}) => ({
  graph: italian,
  repertoireId: R,
  chapterId: first ?? '',
  tracked: none,
  open: new Map<string, string>(),
  startsLeft: 1,
  ...over,
});

/** Every own move of every chapter of `g`, each once. */
const allKeys = (g: RepertoireGraph): string[] => [
  ...new Set(g.chapters.flatMap((c) => chapterOwnKeys(g, c.id))),
];

describe('untrackedIn', () => {
  it('lists the chapter own moves no Review tracks', () => {
    expect(untrackedIn(italian, first ?? '', none)).toHaveLength(4);
    const all = new Set(untrackedIn(italian, first ?? '', none));
    expect(untrackedIn(italian, first ?? '', all)).toEqual([]);
  });

  it('leaves out the moves tracked through another chapter', () => {
    const shared = new Set(untrackedIn(italian, first ?? '', none));
    expect(untrackedIn(italian, second ?? '', shared)).toEqual([
      untrackedIn(italian, second ?? '', none)[3],
    ]);
  });

  it('is empty for a chapter the graph does not hold', () => {
    expect(untrackedIn(italian, 'gone', none)).toEqual([]);
  });
});

describe('isChapterComplete', () => {
  it('is false while the chapter has an untracked own move', () => {
    const allButLast = new Set(
      untrackedIn(italian, first ?? '', none).slice(0, 3),
    );
    expect(isChapterComplete(italian, first ?? '', none)).toBe(false);
    expect(isChapterComplete(italian, first ?? '', allButLast)).toBe(false);
  });

  it('is true once every own move is tracked, through any chapter', () => {
    const all = new Set(allKeys(italian));
    expect(isChapterComplete(italian, first ?? '', all)).toBe(true);
    expect(isChapterComplete(italian, second ?? '', all)).toBe(true);
  });

  it('is true for a chapter the graph does not hold', () => {
    expect(isChapterComplete(italian, 'gone', none)).toBe(true);
  });
});

describe('inProgress', () => {
  it('is the open chapter while it has untracked moves', () => {
    const open = new Map([[R, first ?? '']]);
    expect(inProgress(italian, R, open, none)).toBe(first);
  });

  it('is none once the open chapter has nothing untracked (R-271)', () => {
    const open = new Map([[R, first ?? '']]);
    const all = new Set(untrackedIn(italian, first ?? '', none));
    expect(inProgress(italian, R, open, all)).toBeNull();
  });

  it('is none when the open chapter no longer exists', () => {
    expect(inProgress(italian, R, new Map([[R, 'gone']]), none)).toBeNull();
  });

  it('reads only the open chapter of its own repertoire', () => {
    const open = new Map([['rep-2', first ?? '']]);
    expect(inProgress(italian, R, open, none)).toBeNull();
  });

  it('is none without an open chapter, whatever is tracked (transposition)', () => {
    const shared = new Set(
      untrackedIn(italian, second ?? '', none).slice(0, 3),
    );
    expect(inProgress(italian, R, new Map(), shared)).toBeNull();
  });
});

describe('canLearn', () => {
  it('starts a chapter when nothing is in progress and starts are left', () => {
    expect(canLearn(facts())).toEqual({
      ok: true,
      value: { kind: 'start', count: 4 },
    });
  });

  it('counts only the chapter untracked moves', () => {
    const shared = new Set(untrackedIn(italian, first ?? '', none));
    expect(
      canLearn(facts({ chapterId: second ?? '', tracked: shared })),
    ).toEqual({ ok: true, value: { kind: 'start', count: 1 } });
  });

  it('continues the chapter in progress even with no starts left', () => {
    const open = new Map([[R, first ?? '']]);
    expect(canLearn(facts({ open, startsLeft: 0 }))).toEqual({
      ok: true,
      value: { kind: 'continue', count: 4 },
    });
  });

  it('refuses another chapter while one is in progress (R-270)', () => {
    const open = new Map([[R, first ?? '']]);
    expect(canLearn(facts({ open, chapterId: second ?? '' }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.inProgress, chapterId: first },
    });
  });

  it('refuses a start once the day has no starts left (R-269)', () => {
    expect(canLearn(facts({ startsLeft: 0 }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.noneLeftToday },
    });
  });

  it('starts with exactly one start left', () => {
    expect(canLearn(facts({ startsLeft: 1 })).ok).toBe(true);
    expect(canLearn(facts({ startsLeft: -1 })).ok).toBe(false);
  });

  it('refuses a chapter with nothing new before anything else', () => {
    const all = new Set(untrackedIn(italian, first ?? '', none));
    const open = new Map([[R, second ?? '']]);
    expect(canLearn(facts({ tracked: all, open, startsLeft: 0 }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.nothingNew },
    });
  });

  it('refuses a chapter the graph does not hold as nothing new', () => {
    expect(canLearn(facts({ chapterId: 'gone' }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.nothingNew },
    });
  });

  it('never lets two chapters be learnable while one is in progress', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 5 }),
        (openFirst, startsLeft) => {
          const open = new Map([[R, (openFirst ? first : second) ?? '']]);
          const learnable = italian.chapters.filter(
            (c) => canLearn(facts({ open, startsLeft, chapterId: c.id })).ok,
          );
          expect(learnable).toHaveLength(1);
        },
      ),
    );
  });
});

describe('chapterToLearn', () => {
  it('is the chapter in progress first', () => {
    const open = new Map([[R, second ?? '']]);
    expect(chapterToLearn(italian, R, open, none)).toBe(second);
  });

  it('is the first chapter in order with untracked moves otherwise', () => {
    const done = new Set(untrackedIn(italian, first ?? '', none));
    expect(chapterToLearn(italian, R, new Map(), none)).toBe(first);
    expect(chapterToLearn(italian, R, new Map(), done)).toBe(second);
  });

  it('is none when every chapter is tracked', () => {
    const all = new Set(allKeys(italian));
    expect(chapterToLearn(italian, R, new Map(), all)).toBeNull();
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

describe('chapter learning properties', () => {
  it('holds at most one chapter in progress per repertoire (R-270)', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openChapter,
        fc.integer({ min: 0, max: 3 }),
        (keys, chapterId, startsLeft) => {
          const tracked = new Set(keys);
          const open = openOf(chapterId);
          const states = ruyIds.map((id) =>
            canLearn({
              graph: ruy,
              repertoireId: R,
              chapterId: id,
              tracked,
              open,
              startsLeft,
            }),
          );
          const continuing = ruyIds.filter((_, i) => {
            const s = states[i];
            return s?.ok === true && s.value.kind === 'continue';
          });
          const current = inProgress(ruy, R, open, tracked);
          expect(continuing).toEqual(current === null ? [] : [current]);
          const learnable = states.filter((s) => s.ok).length;
          expect(current === null || learnable === 1).toBe(true);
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
            const state = canLearn({
              graph: ruy,
              repertoireId: R,
              chapterId: chapter,
              tracked,
              open,
              startsLeft: limit - starts,
            });
            if (!state.ok) continue;
            if (state.value.kind === 'start') {
              starts += 1;
              open.set(R, chapter);
            }
            for (const key of untrackedIn(ruy, chapter, tracked).slice(
              0,
              moves,
            ))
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
        expect(inProgress(ruy, R, new Map(), tracked)).toBeNull();
        for (const id of ruyIds) {
          const state = canLearn({
            graph: ruy,
            repertoireId: R,
            chapterId: id,
            tracked,
            open: new Map(),
            startsLeft: 1,
          });
          const fresh = untrackedIn(ruy, id, tracked).length > 0;
          const kind = state.ok ? state.value.kind : 'refused';
          expect(kind).toBe(fresh ? 'start' : 'refused');
        }
      }),
    );
  });

  it('lets a transposed move complete the open chapter (R-270)', () => {
    const [ruyLopez, byNf3] = ruyIds;
    const open = openOf(byNf3 ?? null);
    const ownByNf3 = untrackedIn(ruy, byNf3 ?? '', none);
    const viaRuy = new Set(untrackedIn(ruy, ruyLopez ?? '', none));
    const rest = ownByNf3.filter((key) => !viaRuy.has(key));
    expect(rest.length).toBeLessThan(ownByNf3.length);
    const tracked = new Set([...viaRuy, ...rest]);
    expect(inProgress(ruy, R, open, tracked)).toBeNull();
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
const [edited, other] = narrow.chapters.map((c) => c.id);

describe('coach edits (R-271)', () => {
  it('adding moves to a completed chapter leaves it complete', () => {
    fc.assert(
      fc.property(
        fc.subarray(allKeys(wide)),
        fc.constantFrom<string | null>(null, other ?? null),
        fc.integer({ min: 0, max: 3 }),
        (extra, openId, startsLeft) => {
          const tracked = new Set([
            ...untrackedIn(narrow, edited ?? '', none),
            ...extra,
          ]);
          const open = openOf(openId);
          expect(inProgress(wide, R, open, tracked)).not.toBe(edited);
          const state = canLearn({
            graph: wide,
            repertoireId: R,
            chapterId: edited ?? '',
            tracked,
            open,
            startsLeft,
          });
          expect(state.ok && state.value.kind === 'continue').toBe(false);
        },
      ),
    );
  });

  it('a completed chapter with new moves starts again with a chapter of the day', () => {
    const tracked = new Set(untrackedIn(narrow, edited ?? '', none));
    const learn = (startsLeft: number) =>
      canLearn({
        graph: wide,
        repertoireId: R,
        chapterId: edited ?? '',
        tracked,
        open: new Map(),
        startsLeft,
      });
    expect(learn(1)).toEqual({ ok: true, value: { kind: 'start', count: 1 } });
    expect(learn(0)).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.noneLeftToday },
    });
  });

  it('removing the last untracked moves completes the chapter', () => {
    fc.assert(
      fc.property(fc.subarray(allKeys(narrow)), (extra) => {
        const tracked = new Set([
          ...untrackedIn(narrow, edited ?? '', none),
          ...extra,
        ]);
        const open = openOf(edited ?? null);
        expect(inProgress(wide, R, open, tracked)).toBe(edited);
        expect(inProgress(narrow, R, open, tracked)).toBeNull();
        const next = canLearn({
          graph: narrow,
          repertoireId: R,
          chapterId: other ?? '',
          tracked,
          open,
          startsLeft: 1,
        });
        const fresh = untrackedIn(narrow, other ?? '', tracked).length > 0;
        expect(next.ok).toBe(fresh);
      }),
    );
  });
});

describe('chapterStates: every chapter of a repertoire at once', () => {
  it('answers each chapter as canLearn and picks chapterToLearn, for any day', () => {
    fc.assert(
      fc.property(
        fc.subarray(ruyKeys),
        openChapter,
        fc.integer({ min: 0, max: 3 }),
        (keys, chapterId, startsLeft) => {
          const tracked = new Set(keys);
          const open = openOf(chapterId);
          const base = { graph: ruy, repertoireId: R, tracked, open };
          const { states, toLearn } = chapterStates({ ...base, startsLeft });
          expect([...states.keys()]).toEqual(ruyIds);
          for (const id of ruyIds)
            expect(states.get(id)).toEqual(
              canLearn({ ...base, chapterId: id, startsLeft }),
            );
          expect(toLearn).toBe(chapterToLearn(ruy, R, open, tracked));
        },
      ),
    );
  });

  it('holds no chapter for a graph without chapters', () => {
    const empty: RepertoireGraph = { side: 'white', chapters: [], moves: [] };
    expect(
      chapterStates({
        graph: empty,
        repertoireId: R,
        tracked: none,
        open: new Map([[R, 'gone']]),
        startsLeft: 1,
      }),
    ).toEqual({ states: new Map(), toLearn: null });
  });
});

describe('chapterOwnKeys', () => {
  it("is the chapter's own moves, each once, in line order", () => {
    expect(chapterOwnKeys(italian, first ?? '')).toEqual(
      untrackedIn(italian, first ?? '', none),
    );
    expect(chapterOwnKeys(italian, first ?? '')).toHaveLength(4);
  });

  it('is empty for a chapter the graph does not hold', () => {
    expect(chapterOwnKeys(italian, 'gone')).toEqual([]);
  });
});

describe('chapterOpenedBy: what a learned move opens and closes (R-270)', () => {
  const [e4 = '', , , c3 = ''] = chapterOwnKeys(italian, first ?? '');
  const d3 = chapterOwnKeys(italian, second ?? '').at(-1) ?? '';
  const NOTHING = { start: null, close: null };
  const learned = (over: Partial<Parameters<typeof chapterOpenedBy>[0]> = {}) =>
    chapterOpenedBy({
      graph: italian,
      repertoireId: R,
      open: new Map(),
      tracked: new Set([e4]),
      chapterId: first ?? '',
      moveKey: e4,
      ...over,
    });

  it('opens its chapter when nothing is open', () => {
    expect(learned()).toEqual({ start: first, close: null });
  });

  it('opens nothing when its chapter is already open', () => {
    expect(learned({ open: openOf(first ?? null) })).toEqual(NOTHING);
  });

  it('opens nothing for a chapter that does not hold the move', () => {
    expect(learned({ chapterId: second ?? '', moveKey: c3 })).toEqual(NOTHING);
    expect(learned({ chapterId: 'gone' })).toEqual(NOTHING);
  });

  it('opens nothing while another chapter of the repertoire is in progress', () => {
    const open = openOf(first ?? null);
    const tracked = new Set([e4, d3]);
    expect(
      learned({ open, chapterId: second ?? '', moveKey: d3, tracked }),
    ).toEqual(NOTHING);
  });

  it('closes a complete open chapter and opens its own', () => {
    const open = openOf(first ?? null);
    const tracked = new Set([...chapterOwnKeys(italian, first ?? ''), d3]);
    expect(
      learned({ open, chapterId: second ?? '', moveKey: d3, tracked }),
    ).toEqual({ start: second, close: first });
  });

  it("ignores another repertoire's open chapter", () => {
    expect(learned({ open: new Map([['rep-2', second ?? '']]) })).toEqual({
      start: first,
      close: null,
    });
  });
});

describe('chapterOpeningKeys: the tracked keys chapterOpenedBy reads', () => {
  it('is none when nothing of the repertoire is open', () => {
    expect(chapterOpeningKeys(italian, R, new Map(), first ?? '')).toEqual([]);
    const elsewhere = new Map([['rep-2', second ?? '']]);
    expect(chapterOpeningKeys(italian, R, elsewhere, first ?? '')).toEqual([]);
  });

  it("is none when the move's own chapter is the open one", () => {
    expect(
      chapterOpeningKeys(italian, R, openOf(first ?? null), first ?? ''),
    ).toEqual([]);
  });

  it("is the open chapter's own keys when another chapter is open", () => {
    expect(
      chapterOpeningKeys(italian, R, openOf(first ?? null), second ?? ''),
    ).toEqual(chapterOwnKeys(italian, first ?? ''));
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
    const tracked = new Set(chapterOwnKeys(italian, first ?? ''));
    const open = new Map([
      [R, first ?? ''],
      ['rep-2', ruyIds[0] ?? ''],
    ]);
    expect(completedOpenChapters(open, graphOf, tracked)).toEqual([R]);
  });

  it('names a repertoire whose open chapter the graph no longer holds', () => {
    expect(completedOpenChapters(openOf('gone'), graphOf, none)).toEqual([R]);
  });

  it('leaves a repertoire whose graph is unknown', () => {
    const open = new Map([['rep-3', first ?? '']]);
    expect(completedOpenChapters(open, graphOf, none)).toEqual([]);
  });

  it('names exactly the open chapters inProgress no longer reads', () => {
    fc.assert(
      fc.property(fc.subarray(ruyKeys), openChapter, (keys, chapterId) => {
        const tracked = new Set(keys);
        const open = openOf(chapterId);
        const done = completedOpenChapters(open, () => ruy, tracked);
        const closes =
          chapterId !== null && inProgress(ruy, R, open, tracked) === null;
        expect(done).toEqual(closes ? [R] : []);
      }),
    );
  });
});
