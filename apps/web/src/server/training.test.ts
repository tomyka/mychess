// @vitest-environment node
import {
  allowanceOf,
  VARIATION_REFUSALS,
  NO_PRIORITY,
  playerKeys,
  refuse,
  startReview,
  type Allowance,
  type ReviewPriority,
  type ReviewState,
} from '@mychess/chess';
import type { TrainingScope, TrainingSnapshot } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import { variationTitlesOf } from './variation-names';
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

const games = vi.hoisted(() => ({
  priority:
    vi.fn<
      (
        db: unknown,
        playerId: string,
        moveKeys: readonly string[],
        now: Date,
      ) => Promise<ReviewPriority>
    >(),
  trace: vi.fn<(db: unknown, playerId: string, now: Date) => Promise<number>>(),
  recheck:
    vi.fn<
      (
        db: unknown,
        playerId: string,
        trained: readonly unknown[],
        now: Date,
      ) => Promise<number>
    >(),
}));

vi.mock('@mychess/db', () => ({
  gamePriority: games.priority,
  traceGames: games.trace,
  recheckGames: games.recheck,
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
const LONDON_FIRST = LONDON_GRAPH.variations[0]?.id ?? '';
const LONDON_SECOND = LONDON_GRAPH.variations[1]?.id ?? '';
/** A variation's Learn variation with no new move, or no variation left today. */
const NOTHING_NEW = refuse(VARIATION_REFUSALS.nothingNew);
const NONE_LEFT = refuse(VARIATION_REFUSALS.noneLeftToday);
const TAIMANOV_FIRST = TAIMANOV_GRAPH.variations[0]?.id ?? '';

const review = (key: string): ReviewState => startReview(key, NOW);

/** The snapshot's Allowance: the player's default of 1 unless named. */
const allowance = (
  parts: Partial<Parameters<typeof allowanceOf>[0]> = {},
): Allowance => allowanceOf({ variationsPerDay: 1, ...parts });

const SNAPSHOT: TrainingSnapshot = {
  entries: [
    {
      kind: 'assigned',
      deadline: '2026-10-30',
      position: 1,
      repertoire: { id: OTHER, graph: TAIMANOV_GRAPH, paused: true },
      name: 'Taimanovas',
      side: 'black',
      coachName: 'Name',
    },
    {
      kind: 'own',
      deadline: null,
      position: 0,
      repertoire: { id: ID, graph: LONDON_GRAPH, paused: false },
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
  skippedLearnPass: new Set(['k2|Bf4']),
  allowance: allowance({ own: [[OTHER, 3]], started: [[ID, 1]] }),
  openVariations: new Map([[ID, LONDON_FIRST]]),
  reviewedToday: 0,
  settings: {
    reviewBudget: 20,
    breakEvery: 10,
    learningHold: 40,
    learnArrows: false,
  },
};

/** The account read (accountRepertoires) gives `snapshot`; its cards are the cards' own test. */
const everySnapshot = (snapshot: TrainingSnapshot) =>
  server.account.mockResolvedValue({ snapshot, repertoires: [], trained: [] });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.snapshot.mockReset().mockResolvedValue(SNAPSHOT);
  server.account.mockReset();
  everySnapshot(SNAPSHOT);
  notes.shared.mockReset().mockResolvedValue([]);
  notes.kept.mockReset().mockResolvedValue([]);
  games.priority.mockReset().mockResolvedValue(NO_PRIORITY);
  games.trace.mockReset().mockResolvedValue(0);
  games.recheck.mockReset().mockResolvedValue(0);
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
          paused: true,
          graph: TAIMANOV_GRAPH,
          variationTitles: variationTitlesOf(TAIMANOV_GRAPH),
        },
        {
          id: ID,
          name: 'Londono sistema',
          side: 'white',
          kind: 'own',
          paused: false,
          graph: LONDON_GRAPH,
          variationTitles: variationTitlesOf(LONDON_GRAPH),
        },
      ],
      others: [{ id: THIRD, name: 'Kito', side: 'white', graph: LONDON_GRAPH }],
      reviews: [review('k1|d4'), review('k2|Bf4')],
      tracked: ['k1|d4', 'k2|Bf4'],
      // The player's own "I know this" keys reach the browser (#383).
      skippedLearnPass: ['k2|Bf4'],
      // The player's variations a day, each repertoire's own number and the
      // variations started today, as pairs (R-238, R-269).
      allowance: {
        variationsPerDay: 1,
        ownVariationsPerDay: [[OTHER, 3]],
        startedToday: [[ID, 1]],
      },
      // The open variations, as pairs (R-270).
      openVariations: [[ID, LONDON_FIRST]],
      // Over every repertoire, the session size as the day's limits (R-62).
      limits: { reviews: 20 },
      // No games: nothing for them to set first (R-315).
      priority: { mistakes: [], frequency: [] },
      // The arrows setting reaches the page as stored (R-205).
      learnArrows: false,
      reviewBudget: 20,
      breakEvery: 10,
      coachNotes: [],
      now: NOW,
    });
  });

  it('reads what the account’s games say of the moves it trains (R-315)', async () => {
    const [first = ''] = playerKeys(LONDON_GRAPH);
    games.priority.mockResolvedValue({
      mistakes: new Map([[first, 1.5]]),
      frequency: new Map(),
    });
    const data = await loadTraining(ROKAS, 'review', { kind: 'all' });
    expect(games.priority).toHaveBeenCalledWith(
      DB,
      'rokas',
      [
        ...new Set([
          ...playerKeys(TAIMANOV_GRAPH),
          ...playerKeys(LONDON_GRAPH),
        ]),
      ],
      NOW,
    );
    expect(data?.priority).toEqual({ mistakes: [[first, 1.5]], frequency: [] });
  });

  it('cuts a review of one repertoire at the budget too (R-300)', async () => {
    const scope: TrainingScope = { kind: 'repertoire', repertoireId: ID };
    const data = await loadTraining(ROKAS, 'review', scope);
    expect(data?.limits).toEqual({ reviews: 20 });
  });

  it('leaves the budget less what was reviewed today (R-300)', async () => {
    server.snapshot.mockResolvedValue({ ...SNAPSHOT, reviewedToday: 15 });
    const data = await loadTraining(ROKAS, 'review', { kind: 'all' });
    expect(data?.limits).toEqual({ reviews: 5 });
  });

  it('hands the page the focus to learn, when the URL names one (R-272)', async () => {
    const scope: TrainingScope = { kind: 'repertoire', repertoireId: ID };
    const focus = { repertoireId: ID, variationId: 'c1' };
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
      waiting: 8,
      catchUpDays: 1,
      learningHeld: false,
      pace: 'steady',
      minutes: 2,
      nextDue: null,
      learn: null,
      forecast: [8, 0, 0, 0, 0, 0, 0],
      fromGames: 0,
    });
    everySnapshot(londonDue(LONDON_KEYS.slice(0, 1)));
    expect(await todaySummary(ROKAS)).toMatchObject({ due: 1, minutes: 1 });
  });

  it('traces the account’s games first, then counts the due moves they set first (R-315)', async () => {
    everySnapshot(londonDue(LONDON_KEYS));
    const [first = '', second = ''] = LONDON_KEYS;
    games.priority.mockResolvedValue({
      mistakes: new Map([[first, 1]]),
      frequency: new Map([[second.split('|')[0] ?? '', 2]]),
    });
    expect(await todaySummary(ROKAS)).toMatchObject({ due: 8, fromGames: 2 });
    expect(games.trace).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    const traced = games.trace.mock.invocationCallOrder[0] ?? Infinity;
    const read = server.account.mock.invocationCallOrder[0] ?? -Infinity;
    expect(traced).toBeLessThan(read);
  });

  it('checks the traced games against what the account trains, before weighing them (#499)', async () => {
    const trained = SNAPSHOT.entries.map((entry) => entry.repertoire);
    server.account.mockResolvedValue({
      snapshot: SNAPSHOT,
      repertoires: [],
      trained,
    });
    await todaySummary(ROKAS);
    expect(games.recheck).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      trained,
      NOW,
    );
    const read = server.account.mock.invocationCallOrder[0] ?? Infinity;
    const recheck = games.recheck.mock.invocationCallOrder[0] ?? -Infinity;
    const weigh = games.priority.mock.invocationCallOrder[0] ?? -Infinity;
    expect(read).toBeLessThan(recheck);
    expect(recheck).toBeLessThan(weigh);
    expect(server.account).toHaveBeenCalledOnce();
  });

  it('reads the repertoires again when a check of the games changed something (#499)', async () => {
    server.account
      .mockResolvedValueOnce({
        snapshot: SNAPSHOT,
        repertoires: [],
        trained: [],
      })
      .mockResolvedValueOnce({
        snapshot: londonDue(LONDON_KEYS),
        repertoires: [],
        trained: [],
      });
    games.recheck.mockResolvedValue(1);
    expect(await todaySummary(ROKAS)).toMatchObject({ due: 8 });
    expect(server.account).toHaveBeenCalledTimes(2);
    expect(games.recheck).toHaveBeenCalledOnce();
  });

  it('cuts today’s share at the budget left and names the backlog (R-300, R-302)', async () => {
    everySnapshot({ ...londonDue(LONDON_KEYS), reviewedToday: 17 });
    expect(await todaySummary(ROKAS)).toMatchObject({
      due: 3,
      waiting: 8,
      catchUpDays: 1,
    });
  });

  it('forecasts today and the next six days at the budget, today at what is left of it (R-303, R-311)', async () => {
    // Today's budget is spent but for 3: the other 5 wait for tomorrow.
    everySnapshot({ ...londonDue(LONDON_KEYS), reviewedToday: 17 });
    expect((await todaySummary(ROKAS)).forecast).toEqual([3, 5, 0, 0, 0, 0, 0]);
    // A budget of 3 a day carries the backlog over the following days.
    const small = londonDue(LONDON_KEYS);
    everySnapshot({
      ...small,
      settings: { ...small.settings, reviewBudget: 3 },
    });
    expect((await todaySummary(ROKAS)).forecast).toEqual([3, 3, 2, 0, 0, 0, 0]);
  });

  it('gives the next review time when nothing is due', async () => {
    everySnapshot(londonDue([]));
    expect(await todaySummary(ROKAS)).toEqual({
      due: 0,
      waiting: 0,
      catchUpDays: 0,
      learningHeld: false,
      pace: 'steady',
      minutes: 0,
      nextDue: new Date('2026-10-22T08:00:00Z'),
      learn: null,
      // The eight moves fall due the day after tomorrow.
      forecast: [0, 0, 8, 0, 0, 0, 0],
      fromGames: 0,
    });
  });

  it('names the next repertoire and its variation for the hero’s Learn (R-239, R-273)', async () => {
    // Both trained and not paused, nothing tracked; the Taimanovas comes first.
    // The London started its first variation today and it is open.
    const [taimanov, london] = SNAPSHOT.entries;
    const untouched: TrainingSnapshot = {
      ...SNAPSHOT,
      entries: [taimanov, london].flatMap((e) =>
        e === undefined
          ? []
          : [{ ...e, repertoire: { ...e.repertoire, paused: false } }],
      ),
      reviews: new Map(),
      tracked: new Set<string>(),
      skippedLearnPass: new Set<string>(),
      // Both on the player's default, one variation a day.
      allowance: allowance({ started: [[ID, 1]] }),
    };
    const bothStarted = allowance({
      started: [
        [OTHER, 1],
        [ID, 1],
      ],
    });
    // The Taimanovas may start its first variation, whole.
    everySnapshot(untouched);
    expect((await todaySummary(ROKAS)).learn).toEqual({
      repertoireId: OTHER,
      variationId: TAIMANOV_FIRST,
    });
    // Its variation of the day used, the London continues its open variation.
    everySnapshot({ ...untouched, allowance: bothStarted });
    expect((await todaySummary(ROKAS)).learn).toEqual({
      repertoireId: ID,
      variationId: LONDON_FIRST,
    });
    // Neither may start and nothing is open: no repertoire to learn.
    everySnapshot({
      ...untouched,
      allowance: bothStarted,
      openVariations: new Map(),
    });
    expect(await todaySummary(ROKAS)).toMatchObject({
      learn: null,
    });
  });

  it('learns nothing in a repertoire whose own variations a day is 0: review only (R-269)', async () => {
    const untouched: TrainingSnapshot = {
      ...londonDue([]),
      reviews: new Map(),
      tracked: new Set(),
      allowance: allowance(),
      openVariations: new Map(),
    };
    everySnapshot({ ...untouched, allowance: allowance({ own: [[ID, 0]] }) });
    expect((await todaySummary(ROKAS)).learn).toBeNull();
    // The same repertoire under the player's default may start a variation.
    everySnapshot(untouched);
    expect((await todaySummary(ROKAS)).learn?.repertoireId).toBe(ID);
  });

  it('learns nothing new when the player’s default is 0, unless a repertoire’s own number allows it (R-238, R-269)', async () => {
    const reviewOnly: TrainingSnapshot = {
      ...londonDue([]),
      reviews: new Map(),
      tracked: new Set(),
      allowance: allowance({ variationsPerDay: 0 }),
      openVariations: new Map(),
    };
    everySnapshot(reviewOnly);
    expect((await todaySummary(ROKAS)).learn).toBeNull();
    everySnapshot({
      ...reviewOnly,
      allowance: allowance({ variationsPerDay: 0, own: [[ID, 1]] }),
    });
    expect((await todaySummary(ROKAS)).learn?.repertoireId).toBe(ID);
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
        action: { kind: 'review', count: 8 },
        standing: {
          counts: { notStarted: 0, skipped: 0, due: 8, learned: 0 },
          mastered: false,
        },
      },
    ]);
  });

  it('counts a move entered by "I know this" as skipped (R-151)', async () => {
    const [known = ''] = LONDON_KEYS;
    everySnapshot({
      ...londonDue([]),
      skippedLearnPass: new Set([known]),
    });
    const [row] = await trainedRows(ROKAS);
    expect(row?.standing.counts).toEqual({
      notStarted: 0,
      skipped: 1,
      due: 0,
      learned: 7,
    });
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
        .map((e) => ({ ...e, repertoire: { ...e.repertoire, paused: false } })),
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
});

describe('repertoireTraining', () => {
  it('reads the session account’s counts for that repertoire', async () => {
    server.snapshot.mockResolvedValue(londonDue(LONDON_KEYS.slice(0, 3)));
    expect(await repertoireTraining(ROKAS, ID)).toMatchObject({
      trainable: {
        repertoireId: ID,
        counts: { due: 3 },
        // Every move is learned: no variation has anything new.
        learnStates: Object.fromEntries(
          LONDON_GRAPH.variations.map((c) => [c.id, NOTHING_NEW]),
        ),
        variationsPerDay: 1,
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

  it('estimates an assignment’s deadline from the same snapshot (R-317)', async () => {
    // Both London variations not started, one a day, the deadline today:
    // the second is learned tomorrow.
    server.snapshot.mockResolvedValue({
      ...londonDue([]),
      reviews: new Map(),
      tracked: new Set(),
      allowance: allowance(),
      openVariations: new Map(),
    });
    expect((await repertoireTraining(ROKAS, ID, '2026-10-20'))?.late).toEqual({
      kind: 'late',
      daysLate: 1,
      raise: { perDay: 2, daysLate: 0 },
    });
    expect(
      (await repertoireTraining(ROKAS, ID, '2026-10-21'))?.late,
    ).toBeNull();
    expect((await repertoireTraining(ROKAS, ID))?.late).toBeNull();
  });

  it('gives the repertoire’s standing and each variation’s, by variation id (R-225)', async () => {
    // 3... c5 4. c3 is in the first variation only; 1. d4 opens both.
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
      skippedLearnPass: new Set([d4]),
    });
    const [first, second] = LONDON_GRAPH.variations;
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.standing).toEqual({
      counts: { notStarted: 6, skipped: 1, due: 0, learned: 1 },
      mastered: false,
    });
    expect(training?.variations).toEqual({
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
   * variations started in it today and `open` its open variation, if any;
   * another repertoire started 9 and has its own open variation.
   */
  const fresh = (
    started: number,
    open?: string,
    own: readonly (readonly [string, number])[] = [],
  ): TrainingSnapshot => ({
    ...londonDue([]),
    reviews: new Map(),
    tracked: new Set([LONDON_KEYS[0] ?? '', 'x|y']),
    allowance: allowance({
      own,
      started: [
        [ID, started],
        [OTHER, 9],
      ],
    }),
    openVariations: new Map([
      ...(open === undefined ? [] : [[ID, open] as const]),
      [OTHER, 'c1'],
    ]),
    reviewedToday: 0,
    settings: {
      reviewBudget: 20,
      breakEvery: 10,
      learningHold: 40,
      learnArrows: true,
    },
  });

  // The rules (R-269, R-270) are chess's tests (learn-outlook,
  // repertoireLearning); these check the loader reads this repertoire's part
  // of the snapshot into them, not another's.

  it('reads this repertoire’s variations started today, not another’s (R-269)', async () => {
    // The other repertoire started 9: not counted here.
    server.snapshot.mockResolvedValue(fresh(0));
    const free = await repertoireTraining(ROKAS, ID);
    expect(free?.trainable).toMatchObject({
      start: { kind: 'drill' },
      variationId: LONDON_FIRST,
      limitReached: false,
    });
    server.snapshot.mockResolvedValue(fresh(1));
    const used = await repertoireTraining(ROKAS, ID);
    expect(used?.trainable).toMatchObject({
      start: { kind: 'limitReached' },
      limitReached: true,
    });
    expect(used?.trainable?.learnStates[LONDON_FIRST]).toEqual(NONE_LEFT);
  });

  it('reads this repertoire’s own variations a day, not another’s (R-238, R-269)', async () => {
    server.snapshot.mockResolvedValue(
      fresh(1, undefined, [
        [ID, 2],
        [OTHER, 5],
      ]),
    );
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable).toMatchObject({
      variationsPerDay: 2,
      limitReached: false,
    });
  });

  it('reads this repertoire’s open variation, not another’s (R-270)', async () => {
    // The other repertoire's open `c1` does not open the London's.
    server.snapshot.mockResolvedValue(fresh(0));
    expect(
      (await repertoireTraining(ROKAS, ID))?.trainable?.learnStates[
        LONDON_FIRST
      ],
    ).toMatchObject({ ok: true, value: { kind: 'start' } });
    server.snapshot.mockResolvedValue(fresh(1, LONDON_FIRST));
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable?.learnStates[LONDON_FIRST]).toMatchObject({
      ok: true,
      value: { kind: 'continue' },
    });
    expect(training?.trainable?.learnStates[LONDON_SECOND]).toEqual(
      refuse(VARIATION_REFUSALS.inProgress, { variationId: LONDON_FIRST }),
    );
  });

  /** `snapshot` with its one entry paused, as the domain's isTrainingPaused says. */
  const pausedIn = (snapshot: TrainingSnapshot): TrainingSnapshot => ({
    ...snapshot,
    entries: snapshot.entries.map((e) => ({
      ...e,
      repertoire: { ...e.repertoire, paused: true },
    })),
  });

  it('trains a repertoire not paused now: Review and Learn (R-142)', async () => {
    server.snapshot.mockResolvedValue(londonDue(LONDON_KEYS.slice(0, 2)));
    const training = await repertoireTraining(ROKAS, ID);
    expect(training?.trainable).toMatchObject({
      repertoireId: ID,
      counts: { due: 2 },
    });
  });

  it('trains nothing while paused, yet keeps its standing and each variation’s (R-46, R-228)', async () => {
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
    const ids = LONDON_GRAPH.variations.map((variation) => variation.id);
    expect(Object.keys(training?.variations ?? {})).toEqual(ids);
  });
});
