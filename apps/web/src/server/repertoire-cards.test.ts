import {
  emptyGraph,
  importPgn,
  splitPosition,
  START_KEY,
  type RepertoireGraph,
  type Standing,
  type TodayRow,
} from '@mychess/chess';
import type { TrainingSnapshot } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssignedListItem } from './assignment-pages';
import { cardsOf, repertoireCards, type CardSources } from './repertoire-cards';
import type { MyRepertoire } from './repertoires';

const server = vi.hoisted(() => ({
  own: vi.fn<(account: unknown) => Promise<unknown>>(),
  assigned: vi.fn<(account: unknown) => Promise<unknown>>(),
  list: vi.fn<(account: unknown) => Promise<unknown>>(),
  day: vi.fn<(account: unknown) => Promise<unknown>>(),
}));

// The loaders the cards join read the session account's rows in the db.
vi.mock('./repertoires', () => ({ ownRepertoires: server.own }));
vi.mock('./assignment-pages', () => ({ assignedListItems: server.assigned }));
vi.mock('./training', () => ({
  trainedRows: server.list,
  trainingDay: server.day,
}));

const NOW = new Date('2026-11-30T09:00:00Z');

const STANDING: Standing = {
  counts: { learned: 0, due: 0, skipped: 0, notStarted: 3 },
  mastered: false,
};

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const ITALIAN = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
const SICILIAN = graph('1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 *');

const row = (repertoireId: string, over: Partial<TodayRow> = {}): TodayRow => ({
  repertoireId,
  due: 0,
  toLearn: 0,
  action: null,
  standing: STANDING,
  ...over,
});

const own = (id: string, name: string, teaching = false): MyRepertoire => ({
  id,
  name,
  side: 'white',
  chapters: 1,
  moves: 5,
  updatedAt: NOW,
  forkCoachName: null,
  assignedTo: teaching ? 2 : 0,
  teaching,
});

const CARO_KANN: AssignedListItem = {
  repertoireId: 'x',
  name: 'Caro-Kann',
  side: 'black',
  chapters: 2,
  moves: 30,
  coachName: 'R. Vaitkus',
  deadline: null,
  badges: { overdue: false, paused: true, updated: false },
};

const sources = (over: Partial<CardSources> = {}): CardSources => ({
  own: [],
  assigned: [],
  rows: [],
  graphs: new Map(),
  ...over,
});

describe('cardsOf', () => {
  it('keeps the training order of the rows', () => {
    const cards = cardsOf(
      sources({
        own: [own('a', 'Alpha'), own('b', 'Beta')],
        rows: [
          row('b', { due: 2, action: { kind: 'review', count: 2 } }),
          row('a'),
        ],
      }),
    );
    expect(cards.map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('puts teaching material last, by name, without training (owner question 3)', () => {
    const cards = cardsOf(
      sources({
        own: [
          own('t2', 'Zeta', true),
          own('a', 'Alpha'),
          own('t1', 'Eta', true),
        ],
        rows: [row('a')],
      }),
    );
    expect(cards.map((c) => [c.id, c.training === null])).toEqual([
      ['a', false],
      ['t1', true],
      ['t2', true],
    ]);
  });

  it('shows each card’s split position, the start one when its graph is missing', () => {
    const cards = cardsOf(
      sources({
        own: [own('a', 'Alpha'), own('b', 'Beta'), own('t', 'Teach', true)],
        rows: [row('a'), row('b')],
        graphs: new Map([
          ['a', ITALIAN],
          ['t', SICILIAN],
        ]),
      }),
    );
    expect(cards.map((c) => c.splitKey)).toEqual([
      splitPosition(ITALIAN),
      START_KEY,
      splitPosition(SICILIAN),
    ]);
    expect(splitPosition(SICILIAN)).not.toBe(START_KEY);
  });

  it('gives an own repertoire its facts and counts', () => {
    const cards = cardsOf(
      sources({
        own: [{ ...own('a', 'Alpha'), forkCoachName: 'R. Vaitkus' }],
        rows: [row('a')],
      }),
    );
    expect(cards[0]).toMatchObject({
      id: 'a',
      name: 'Alpha',
      side: 'white',
      chapters: 1,
      moves: 5,
      facts: {
        kind: 'own',
        updatedAt: NOW,
        forkCoachName: 'R. Vaitkus',
        assignedTo: 0,
      },
    });
  });

  it('gives teaching material its assignee count', () => {
    const cards = cardsOf(sources({ own: [own('t', 'Teach', true)] }));
    expect(cards[0]?.facts).toEqual({
      kind: 'own',
      updatedAt: NOW,
      forkCoachName: null,
      assignedTo: 2,
    });
  });

  it('gives an assignment its coach, deadline and badges', () => {
    const cards = cardsOf(
      sources({
        assigned: [CARO_KANN],
        rows: [row('x')],
        graphs: new Map([['x', emptyGraph('black')]]),
      }),
    );
    expect(cards[0]).toMatchObject({
      id: 'x',
      name: 'Caro-Kann',
      side: 'black',
      chapters: 2,
      moves: 30,
      splitKey: START_KEY,
    });
    expect(cards[0]?.facts).toEqual({
      kind: 'assigned',
      coachName: 'R. Vaitkus',
      deadline: null,
      badges: { overdue: false, paused: true, updated: false },
    });
  });

  it('carries a row’s standing, due and action as the card’s training', () => {
    const cards = cardsOf(
      sources({
        own: [own('a', 'Alpha')],
        rows: [
          row('a', {
            due: 1,
            toLearn: 4,
            action: { kind: 'learn', count: 4 },
          }),
        ],
      }),
    );
    expect(cards[0]?.training).toEqual({
      standing: STANDING,
      due: 1,
      action: { kind: 'learn', count: 4 },
    });
  });

  it('leaves out a row with neither an own repertoire nor an assignment', () => {
    expect(cardsOf(sources({ rows: [row('gone')] }))).toEqual([]);
  });

  it('leaves out an own repertoire the account neither trains nor teaches', () => {
    expect(cardsOf(sources({ own: [own('a', 'Alpha')] }))).toEqual([]);
  });
});

/** Rokas, signed in and onboarded: the session account. */
const ACCOUNT: Account = {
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

interface Held {
  readonly id: string;
  readonly graph: RepertoireGraph;
}

/**
 * A training day read whose snapshot holds `entries` and `others`: only
 * the parts of the snapshot the cards read.
 */
function dayRead(
  entries: readonly Held[],
  others: readonly Held[],
): {
  snapshot: {
    entries: { repertoire: Held }[];
    others: Pick<TrainingSnapshot['others'][number], 'id' | 'graph'>[];
  };
} {
  return {
    snapshot: {
      entries: entries.map((repertoire) => ({ repertoire })),
      others: others.map(({ id, graph: g }) => ({
        id,
        name: id,
        side: 'white',
        graph: g,
      })),
    },
  };
}

describe('repertoireCards', () => {
  beforeEach(() => {
    server.own.mockResolvedValue([own('a', 'Alpha'), own('t', 'Teach', true)]);
    server.assigned.mockResolvedValue([CARO_KANN]);
    server.list.mockResolvedValue([row('x'), row('a')]);
    server.day.mockResolvedValue(
      dayRead(
        [
          { id: 'a', graph: ITALIAN },
          { id: 'x', graph: emptyGraph('black') },
        ],
        [{ id: 't', graph: SICILIAN }],
      ),
    );
  });

  it('joins the session account’s repertoires, assignments and training', async () => {
    const cards = await repertoireCards(ACCOUNT);
    expect(cards.map((c) => [c.id, c.splitKey])).toEqual([
      ['x', START_KEY],
      ['a', splitPosition(ITALIAN)],
      ['t', splitPosition(SICILIAN)],
    ]);
    for (const loader of [server.own, server.assigned, server.list, server.day])
      expect(loader).toHaveBeenCalledWith(ACCOUNT);
  });

  it('shows the start position for every card when the account trains nothing', async () => {
    server.day.mockResolvedValue(undefined);
    server.list.mockResolvedValue([]);
    const cards = await repertoireCards(ACCOUNT);
    expect(cards.map((c) => [c.id, c.splitKey])).toEqual([['t', START_KEY]]);
  });
});
