import {
  CHAPTER_REFUSALS,
  ok,
  playerKeys,
  refuse,
  startReview,
  untrackedIn,
  type ReviewState,
} from '@mychess/chess';
import type { TrainingScope, TrainingSnapshot } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import { chapterTitlesOf } from './chapter-names';
import {
  loadTraining,
  repertoireTraining,
  trainedRows,
  todaySummary,
} from './training';

const ID = '7d1f8f3e-5b8a-4c3e-9a51-2f0e6b7c9d10';
const OTHER = '0b6c2a4e-1f3d-4e5a-8b7c-9d0e1f2a3b4c';
const THIRD = '5e2d9c1b-7a3f-4b6e-8d0c-1f2e3a4b5c6d';
const DB = { name: 'the db' };
const NOW = new Date('2026-10-20T08:00:00Z');

const server = vi.hoisted(() => ({
  snapshot:
    vi.fn<
      (
        db: unknown,
        playerId: string,
        scope: unknown,
        now: Date,
      ) => Promise<unknown>
    >(),
  account:
    vi.fn<(db: unknown, accountId: string, now: Date) => Promise<unknown>>(),
}));

const notes = vi.hoisted(() => ({
  shared: vi.fn<
    (
      db: unknown,
      ownerId: string,
      repertoireId: string,
    ) => Promise<
      {
        coachId: string;
        coachName: string;
        moveKey: string;
        text: string;
        updatedAt: Date;
      }[]
    >
  >(),
  kept: vi.fn<
    (
      db: unknown,
      playerId: string,
      forkId: string,
    ) => Promise<{ moveKey: string; text: string; coachName: string }[]>
  >(),
}));

vi.mock('@mychess/db', () => ({
  trainingSnapshot: server.snapshot,
  accountRepertoires: server.account,
  coachNotesOn: notes.shared,
  forkCoachNotesOn: notes.kept,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

/** Rokas, signed in and onboarded: the session account. */
const ROKAS: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

const LONDON_GRAPH = graphOf(LONDON);
const TAIMANOV_GRAPH = graphOf(TAIMANOV, 'black');
const LONDON_FIRST = LONDON_GRAPH.chapters[0]?.id ?? '';
const LONDON_SECOND = LONDON_GRAPH.chapters[1]?.id ?? '';
/** A chapter's Learn chapter with no new move, or no chapter left today. */
const NOTHING_NEW = refuse(CHAPTER_REFUSALS.nothingNew);
const NONE_LEFT = refuse(CHAPTER_REFUSALS.noneLeftToday);
const TAIMANOV_FIRST = TAIMANOV_GRAPH.chapters[0]?.id ?? '';
/** The new moves of a chapter with `tracked` tracked. */
const untrackedCount = (
  graph: typeof LONDON_GRAPH,
  chapterId: string,
  tracked: readonly string[] = [],
): number => untrackedIn(graph, chapterId, new Set(tracked)).length;

const review = (key: string): ReviewState => startReview(key, NOW);

const SNAPSHOT: TrainingSnapshot = {
  entries: [
    {
      kind: 'assigned',
      deadline: '2026-10-30',
      position: 1,
      repertoire: { id: OTHER, graph: TAIMANOV_GRAPH, active: false },
      name: 'Taimanovas',
      side: 'black',
      coachName: 'Name',
    },
    {
      kind: 'own',
      deadline: null,
      position: 0,
      repertoire: { id: ID, graph: LONDON_GRAPH, active: true },
      name: 'Londono sistema',
      side: 'white',
      coachName: null,
    },
  ],
  others: [{ id: THIRD, name: 'Kito', side: 'white', graph: LONDON_GRAPH }],
  reviews: new Map([
    ['k1|d4', review('k1|d4')],
    ['k2|Bf4', review('k2|Bf4')],
  ]),
  tracked: new Set(['k1|d4', 'k2|Bf4']),
  knownWithoutLearning: new Set(['k2|Bf4']),
  startedToday: new Map([[ID, 1]]),
  openChapters: new Map([[ID, LONDON_FIRST]]),
  chaptersPerDayOf: new Map([[OTHER, 3]]),
  settings: { sessionSize: 20, chaptersPerDay: 1, learnArrows: false },
};

/** The all-repertoire snapshot of a player who trains nothing. */
const NOTHING: TrainingSnapshot = {
  ...SNAPSHOT,
  entries: [],
  others: [],
  reviews: new Map(),
  tracked: new Set(),
  knownWithoutLearning: new Set(),
  startedToday: new Map(),
  openChapters: new Map(),
  chaptersPerDayOf: new Map(),
};

/** The account read (accountRepertoires) gives `snapshot`; its cards are the cards' own test. */
const everySnapshot = (snapshot: TrainingSnapshot) =>
  server.account.mockResolvedValue({ snapshot, repertoires: [] });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.snapshot.mockReset().mockResolvedValue(SNAPSHOT);
  server.account.mockReset();
  everySnapshot(SNAPSHOT);
  notes.shared.mockReset().mockResolvedValue([]);
  notes.kept.mockReset().mockResolvedValue([]);
  return () => {
    vi.useRealTimers();
  };
});

describe('loadTraining', () => {
  it("reads the session account's snapshot as of now, for the scope", async () => {
    const scope: TrainingScope = { kind: 'repertoire', repertoireId: ID };
    await loadTraining(ROKAS, 'review', scope);
    expect(server.snapshot).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      scope,
      NOW,
    );
  });

  it('hands the page plain data in the learn order', async () => {
    expect(await loadTraining(ROKAS, 'learn', { kind: 'all' })).toEqual({
      mode: 'learn',
      entries: [
        {
          id: OTHER,
          name: 'Taimanovas',
          side: 'black',
          kind: 'assigned',
          // The assigning coach's name, for its notes (R-174).
          coachName: 'Name',
          active: false,
          graph: TAIMANOV_GRAPH,
          chapterTitles: chapterTitlesOf(TAIMANOV_GRAPH),
        },
        {
          id: ID,
          name: 'Londono sistema',
          side: 'white',
          kind: 'own',
          active: true,
          graph: LONDON_GRAPH,
          chapterTitles: chapterTitlesOf(LONDON_GRAPH),
        },
      ],
      others: [{ id: THIRD, name: 'Kito', side: 'white', graph: LONDON_GRAPH }],
      reviews: [review('k1|d4'), review('k2|Bf4')],
      tracked: ['k1|d4', 'k2|Bf4'],
      // The player's own "I know this" keys reach the browser (#383).
      knownWithoutLearning: ['k2|Bf4'],
      // The player's chapters a day, each repertoire's own number and the
      // chapters started today, as pairs (R-238, R-269).
      allowance: {
        chaptersPerDay: 1,
        ownChaptersPerDay: [[OTHER, 3]],
        startedToday: [[ID, 1]],
      },
      // The open chapters, as pairs (R-270).
      openChapters: [[ID, LONDON_FIRST]],
      // The session size as the day's limits (R-62).
      limits: { reviews: 20 },
      // The arrows setting reaches the page as stored (R-205).
      learnArrows: false,
      coachNotes: [],
      now: NOW,
    });
  });

  it('hands the page the focus to learn, when the URL names one (R-272)', async () => {
    const scope: TrainingScope = { kind: 'repertoire', repertoireId: ID };
    const focus = { repertoireId: ID, chapterId: 'c1' };
    const data = await loadTraining(ROKAS, 'learn', scope, focus);
    expect(data?.focus).toEqual(focus);
    const whole = await loadTraining(ROKAS, 'learn', scope);
    expect(whole === undefined ? 'none' : 'focus' in whole).toBe(false);
  });

  it("reads the coach notes on the session account's own repertoires only, the fork's first (R-107, R-43, R-49)", async () => {
    notes.kept.mockResolvedValue([
      { moveKey: 'k1|d4', text: 'Kept.', coachName: 'Former coach' },
    ]);
    notes.shared.mockResolvedValue([
      {
        coachId: 'coach-1',
        coachName: 'Coach One',
        moveKey: 'k2|Bf4',
        text: 'Shared.',
        updatedAt: NOW,
      },
    ]);
    const data = await loadTraining(ROKAS, 'review', { kind: 'all' });
    // The session account's id, never one from the request; the assigned
    // repertoire's notes are its comments (R-102).
    expect(notes.shared).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID);
    expect(notes.kept).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID);
    // Plain data with no coach account id.
    expect(data?.coachNotes).toEqual([
      {
        repertoireId: ID,
        moveKey: 'k1|d4',
        coachName: 'Former coach',
        text: 'Kept.',
        source: 'fork',
      },
      {
        repertoireId: ID,
        moveKey: 'k2|Bf4',
        coachName: 'Coach One',
        text: 'Shared.',
        source: 'shared',
      },
    ]);
  });

  it('refuses an assigned entry the snapshot gives no coach name: a programmer error', async () => {
    const [assigned, own] = SNAPSHOT.entries;
    if (assigned === undefined || own === undefined) throw new Error('two');
    server.snapshot.mockResolvedValue({
      ...SNAPSHOT,
      entries: [{ ...assigned, coachName: null }, own],
    });
    await expect(
      loadTraining(ROKAS, 'review', { kind: 'all' }),
    ).rejects.toThrow('an assigned training entry names its coach');
  });

  it('is undefined for a scope the player does not train', async () => {
    server.snapshot.mockResolvedValue(undefined);
    expect(
      await loadTraining(ROKAS, 'review', {
        kind: 'repertoire',
        repertoireId: OTHER,
      }),
    ).toBeUndefined();
    expect(notes.shared).not.toHaveBeenCalled();
    expect(notes.kept).not.toHaveBeenCalled();
  });
});

/** Every own move of the London: eight keys. */
const LONDON_KEYS = [...new Set(playerKeys(LONDON_GRAPH))];

/** A snapshot of the London alone, with Reviews of `due` keys due now. */
function londonDue(due: readonly string[]): TrainingSnapshot {
  const later = new Date('2026-10-22T08:00:00Z');
  return {
    ...SNAPSHOT,
    entries: SNAPSHOT.entries.filter((e) => e.repertoire.id === ID),
    others: [],
    reviews: new Map(
      LONDON_KEYS.map((key) => {
        const r = review(key);
        const at = due.includes(key) ? NOW : later;
        return [key, { ...r, fsrs: { ...r.fsrs, due: at } }];
      }),
    ),
    tracked: new Set(LONDON_KEYS),
  };
}

describe('todaySummary (U1-M1-3)', () => {
  it("reads the session account's every repertoire as of now, and no coach notes", async () => {
    await todaySummary(ROKAS);
    expect(server.account).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    expect(server.snapshot).not.toHaveBeenCalled();
    expect(notes.shared).not.toHaveBeenCalled();
    expect(notes.kept).not.toHaveBeenCalled();
  });

  it('counts the due moves and rounds the minutes up', async () => {
    expect(LONDON_KEYS).toHaveLength(8);
    everySnapshot(londonDue(LONDON_KEYS));
    // 8 moves at 8 s: 64 s, about 2 minutes. No rows: the shell's badge
    // reads this on every page.
    expect(await todaySummary(ROKAS)).toEqual({
      due: 8,
      toLearn: 0,
      minutes: 2,
      nextDue: null,
      learnRepertoireId: null,
      learnChapterId: null,
    });
    everySnapshot(londonDue(LONDON_KEYS.slice(0, 1)));
    expect(await todaySummary(ROKAS)).toMatchObject({ due: 1, minutes: 1 });
  });

  it('gives the next review time when nothing is due', async () => {
    everySnapshot(londonDue([]));
    expect(await todaySummary(ROKAS)).toEqual({
      due: 0,
      toLearn: 0,
      minutes: 0,
      nextDue: new Date('2026-10-22T08:00:00Z'),
      learnRepertoireId: null,
      learnChapterId: null,
    });
  });

  it('is all zero when the player trains nothing', async () => {
    everySnapshot(NOTHING);
    expect(await todaySummary(ROKAS)).toEqual({
      due: 0,
      toLearn: 0,
      minutes: 0,
      nextDue: null,
      learnRepertoireId: null,
      learnChapterId: null,
    });
  });

  it('names the next repertoire and its chapter for the hero’s Learn (R-239, R-273)', async () => {
    // Both trained and active, nothing tracked; the Taimanovas comes first.
    // The London started its first chapter today and it is open.
    const [taimanov, london] = SNAPSHOT.entries;
    const untouched: TrainingSnapshot = {
      ...SNAPSHOT,
      entries: [taimanov, london].flatMap((e) =>
        e === undefined
          ? []
          : [{ ...e, repertoire: { ...e.repertoire, active: true } }],
      ),
      reviews: new Map(),
      tracked: new Set<string>(),
      knownWithoutLearning: new Set<string>(),
      // Both on the player's default, one chapter a day.
      chaptersPerDayOf: new Map(),
    };
    // The Taimanovas may start its first chapter, whole.
    everySnapshot(untouched);
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: untrackedCount(TAIMANOV_GRAPH, TAIMANOV_FIRST),
      learnRepertoireId: OTHER,
      learnChapterId: TAIMANOV_FIRST,
    });
    // Its chapter of the day used, the London continues its open chapter.
    everySnapshot({
      ...untouched,
      startedToday: new Map([
        [OTHER, 1],
        [ID, 1],
      ]),
    });
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: untrackedCount(LONDON_GRAPH, LONDON_FIRST),
      learnRepertoireId: ID,
      learnChapterId: LONDON_FIRST,
    });
    // Neither may start and nothing is open: no repertoire to learn.
    everySnapshot({
      ...untouched,
      startedToday: new Map([
        [OTHER, 1],
        [ID, 1],
      ]),
      openChapters: new Map(),
    });
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: 0,
      learnRepertoireId: null,
      learnChapterId: null,
    });
  });

  it('learns nothing in a repertoire whose own chapters a day is 0: review only (R-269)', async () => {
    const untouched: TrainingSnapshot = {
      ...londonDue([]),
      reviews: new Map(),
      tracked: new Set(),
      startedToday: new Map(),
      openChapters: new Map(),
    };
    everySnapshot({ ...untouched, chaptersPerDayOf: new Map([[ID, 0]]) });
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: 0,
      learnRepertoireId: null,
    });
    // The same repertoire under the player's default may start a chapter.
    everySnapshot(untouched);
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: untrackedCount(LONDON_GRAPH, LONDON_FIRST),
      learnRepertoireId: ID,
    });
  });

  it('learns nothing new when the player’s default is 0, unless a repertoire’s own number allows it (R-238, R-269)', async () => {
    const reviewOnly: TrainingSnapshot = {
      ...londonDue([]),
      reviews: new Map(),
      tracked: new Set(),
      startedToday: new Map(),
      openChapters: new Map(),
      settings: { ...SNAPSHOT.settings, chaptersPerDay: 0 },
    };
    everySnapshot(reviewOnly);
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: 0,
      learnRepertoireId: null,
    });
    everySnapshot({ ...reviewOnly, chaptersPerDayOf: new Map([[ID, 1]]) });
    expect(await todaySummary(ROKAS)).toMatchObject({
      toLearn: untrackedCount(LONDON_GRAPH, LONDON_FIRST),
      learnRepertoireId: ID,
    });
  });
});

describe('trainedRows (R-221)', () => {
  it("reads the session account's every repertoire as of now", async () => {
    await trainedRows(ROKAS);
    expect(server.account).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    expect(server.snapshot).not.toHaveBeenCalled();
  });

  it('gives each repertoire its due count, action and standing', async () => {
    everySnapshot(londonDue(LONDON_KEYS));
    expect(await trainedRows(ROKAS)).toEqual([
      {
        repertoireId: ID,
        due: 8,
        // Every move is tracked: nothing is left to learn.
        toLearn: 0,
        action: { kind: 'review', count: 8 },
        standing: {
          counts: { notStarted: 0, skipped: 0, due: 8, learned: 0 },
          mastered: false,
        },
      },
    ]);
  });

  it('still lists a repertoire with nothing due', async () => {
    everySnapshot(londonDue([]));
    expect(await trainedRows(ROKAS)).toMatchObject([
      {
        repertoireId: ID,
        due: 0,
        action: null,
        standing: { counts: { notStarted: 0, skipped: 0, due: 0, learned: 8 } },
      },
    ]);
  });

  it('counts a move entered by "I know this" as skipped (R-151)', async () => {
    const [known = ''] = LONDON_KEYS;
    everySnapshot({
      ...londonDue([]),
      knownWithoutLearning: new Set([known]),
    });
    const [row] = await trainedRows(ROKAS);
    expect(row?.standing.counts).toEqual({
      notStarted: 0,
      skipped: 1,
      due: 0,
      learned: 7,
    });
  });

  it('lists nothing when the player trains nothing', async () => {
    everySnapshot(NOTHING);
    expect(await trainedRows(ROKAS)).toEqual([]);
  });

  it('lists every repertoire, the ones with due moves first (R-207, R-221)', async () => {
    // The London is first in the learn order but has nothing due.
    const london = londonDue([]);
    const [taimanovKey = ''] = playerKeys(TAIMANOV_GRAPH);
    const early = review(taimanovKey);
    everySnapshot({
      ...london,
      entries: [...SNAPSHOT.entries]
        .reverse()
        .map((e) => ({ ...e, repertoire: { ...e.repertoire, active: true } })),
      reviews: new Map([
        ...london.reviews,
        [taimanovKey, { ...early, fsrs: { ...early.fsrs, due: NOW } }],
      ]),
      tracked: new Set([...london.tracked, taimanovKey]),
    });
    const rows = await trainedRows(ROKAS);
    expect(rows.map((r) => [r.repertoireId, r.due, r.action])).toEqual([
      [OTHER, 1, { kind: 'review', count: 1 }],
      [ID, 0, null],
    ]);
  });

  it('orders repertoires with due moves the most urgent first (R-207)', async () => {
    const london = londonDue(LONDON_KEYS.slice(0, 1));
    const [taimanovKey = ''] = playerKeys(TAIMANOV_GRAPH);
    const early = review(taimanovKey);
    const earlier = new Date(NOW.getTime() - 60 * 60 * 1000);
    everySnapshot({
      ...london,
      entries: SNAPSHOT.entries.map((e) => ({
        ...e,
        repertoire: { ...e.repertoire, active: true },
      })),
      reviews: new Map([
        ...london.reviews,
        [taimanovKey, { ...early, fsrs: { ...early.fsrs, due: earlier } }],
      ]),
      tracked: new Set([...london.tracked, taimanovKey]),
    });
    const rows = await trainedRows(ROKAS);
    expect(rows.map((r) => [r.repertoireId, r.due])).toEqual([
      [OTHER, 1],
      [ID, 1],
    ]);
  });
});

describe('repertoireTraining', () => {
  it('reads the session account’s counts for that repertoire', async () => {
    server.snapshot.mockResolvedValue(londonDue(LONDON_KEYS.slice(0, 3)));
    expect(await repertoireTraining(ROKAS, ID)).toMatchObject({
      trainable: {
        repertoireId: ID,
        counts: { due: 3, toLearn: 0 },
        // Every move is learned: no chapter has anything new.
        learnStates: Object.fromEntries(
          LONDON_GRAPH.chapters.map((c) => [c.id, NOTHING_NEW]),
        ),
        chaptersPerDay: 1,
        // Nothing is left, which is no limit.
        limitReached: false,
      },
    });
    expect(server.snapshot).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      { kind: 'repertoire', repertoireId: ID },
      NOW,
    );
  });

  it('is null for a repertoire the player does not train', async () => {
    server.snapshot.mockResolvedValue(undefined);
    expect(await repertoireTraining(ROKAS, OTHER)).toBeNull();
  });

  it('gives the repertoire’s standing and each chapter’s, by chapter id (R-225)', async () => {
    // 3... c5 4. c3 is in the first chapter only; 1. d4 opens both.
    const c3 = LONDON_KEYS.find((key) => key.endsWith('|c3')) ?? '';
    const d4 = LONDON_KEYS.find((key) => key.endsWith('|d4')) ?? '';
    const later = new Date('2026-10-22T08:00:00Z');
    const learned = (key: string): ReviewState => {
      const r = review(key);
      return { ...r, fsrs: { ...r.fsrs, due: later } };
    };
    server.snapshot.mockResolvedValue({
      ...londonDue([]),
      reviews: new Map([
        [c3, learned(c3)],
        [d4, learned(d4)],
      ]),
      tracked: new Set([c3, d4]),
      knownWithoutLearning: new Set([d4]),
    });
    const [first, second] = LONDON_GRAPH.chapters;
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.standing).toEqual({
      counts: { notStarted: 6, skipped: 1, due: 0, learned: 1 },
      mastered: false,
    });
    expect(training?.chapters).toEqual({
      [first?.id ?? 'first']: {
        counts: { notStarted: 3, skipped: 1, due: 0, learned: 1 },
        mastered: false,
      },
      [second?.id ?? 'second']: {
        counts: { notStarted: 3, skipped: 1, due: 0, learned: 0 },
        mastered: false,
      },
    });
  });

  /**
   * The London with one move tracked, another repertoire's key, `started`
   * chapters started in it today and `open` its open chapter, if any;
   * another repertoire started 9 and has its own open chapter.
   */
  const fresh = (
    started: number,
    open?: string,
    chaptersPerDayOf: ReadonlyMap<string, number> = new Map(),
  ): TrainingSnapshot => ({
    ...londonDue([]),
    reviews: new Map(),
    tracked: new Set([LONDON_KEYS[0] ?? '', 'x|y']),
    startedToday: new Map([
      [ID, started],
      [OTHER, 9],
    ]),
    openChapters: new Map([
      ...(open === undefined ? [] : [[ID, open] as const]),
      [OTHER, 'c1'],
    ]),
    chaptersPerDayOf,
    settings: { sessionSize: 20, chaptersPerDay: 1, learnArrows: true },
  });

  /** The London's first chapter's new moves, its first move tracked. */
  const firstChapterLeft = (): number =>
    untrackedCount(LONDON_GRAPH, LONDON_FIRST, LONDON_KEYS.slice(0, 1));

  it('answers each chapter’s Learn chapter from this repertoire’s tracked moves, starts and open chapter alone (R-269, R-270, R-275)', async () => {
    server.snapshot.mockResolvedValue(fresh(0));
    const training = await repertoireTraining(ROKAS, ID);
    // Not the other repertoire's starts nor its open chapter, `c1`, which
    // would make the London's first chapter one to continue.
    expect(training?.trainable?.learnStates).toEqual({
      [LONDON_FIRST]: ok({ kind: 'start', count: firstChapterLeft() }),
      [LONDON_SECOND]: ok({
        kind: 'start',
        count: untrackedCount(
          LONDON_GRAPH,
          LONDON_SECOND,
          LONDON_KEYS.slice(0, 1),
        ),
      }),
    });
    expect(training?.trainable?.chaptersPerDay).toBe(1);
    expect(training?.trainable?.counts.toLearn).toBe(firstChapterLeft());
    expect(training?.trainable?.limitReached).toBe(false);
  });

  it('gives this repertoire’s own chapters a day, not another’s (R-238, R-269)', async () => {
    server.snapshot.mockResolvedValue(
      fresh(
        1,
        undefined,
        new Map([
          [ID, 2],
          [OTHER, 5],
        ]),
      ),
    );
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable?.chaptersPerDay).toBe(2);
    // Its own 2 a day leave a second chapter to start.
    expect(training?.trainable?.learnStates[LONDON_FIRST]).toEqual(
      ok({ kind: 'start', count: firstChapterLeft() }),
    );
    expect(training?.trainable?.counts.toLearn).toBe(firstChapterLeft());
    expect(training?.trainable?.limitReached).toBe(false);
  });

  it('starts no chapter in a repertoire whose own number is 0 (R-269: review only)', async () => {
    server.snapshot.mockResolvedValue(fresh(0, undefined, new Map([[ID, 0]])));
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable?.chaptersPerDay).toBe(0);
    expect(training?.trainable?.learnStates[LONDON_FIRST]).toEqual(NONE_LEFT);
    expect(training?.trainable?.counts.toLearn).toBe(0);
  });

  it('says when today’s chapters are used while moves are left (decision 11)', async () => {
    server.snapshot.mockResolvedValue(fresh(1));
    expect(await repertoireTraining(ROKAS, ID)).toMatchObject({
      trainable: {
        counts: { due: 0, toLearn: 0 },
        learnStates: {
          [LONDON_FIRST]: NONE_LEFT,
          [LONDON_SECOND]: NONE_LEFT,
        },
        chaptersPerDay: 1,
        limitReached: true,
      },
    });
  });

  it('continues the open chapter with today’s chapter used, with no limit, and locks the others on it (R-270)', async () => {
    server.snapshot.mockResolvedValue(fresh(1, LONDON_FIRST));
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable?.learnStates).toEqual({
      [LONDON_FIRST]: ok({ kind: 'continue', count: firstChapterLeft() }),
      [LONDON_SECOND]: refuse(CHAPTER_REFUSALS.inProgress, {
        chapterId: LONDON_FIRST,
      }),
    });
    expect(training?.trainable?.counts.toLearn).toBe(firstChapterLeft());
    expect(training?.trainable?.limitReached).toBe(false);
  });

  /** `snapshot` with its one entry paused: the domain's isTrainingActive said no. */
  const pausedIn = (snapshot: TrainingSnapshot): TrainingSnapshot => ({
    ...snapshot,
    entries: snapshot.entries.map((e) => ({
      ...e,
      repertoire: { ...e.repertoire, active: false },
    })),
  });

  it('trains an active repertoire now: Review and Learn (R-142)', async () => {
    server.snapshot.mockResolvedValue(londonDue(LONDON_KEYS.slice(0, 2)));
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable).toMatchObject({
      repertoireId: ID,
      counts: { due: 2, toLearn: 0 },
    });
  });

  it('trains nothing while paused, yet keeps its standing and each chapter’s (R-46, R-228)', async () => {
    server.snapshot.mockResolvedValue(
      pausedIn(londonDue(LONDON_KEYS.slice(0, 2))),
    );
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable).toBeNull();
    // 8 own moves, all tracked: 2 due now, 6 learned.
    expect(training?.standing).toEqual({
      counts: { notStarted: 0, skipped: 0, due: 2, learned: 6 },
      mastered: false,
    });
    const ids = LONDON_GRAPH.chapters.map((chapter) => chapter.id);
    expect(Object.keys(training?.chapters ?? {})).toEqual(ids);
  });
});
