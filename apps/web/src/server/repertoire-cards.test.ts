// @vitest-environment node
import {
  allowanceOf,
  emptyGraph,
  importPgn,
  splitPosition,
  START_KEY,
  type RepertoireGraph,
  type Standing,
  type TodayRow,
} from '@mychess/chess';
import type {
  AssignedAccountRepertoire,
  OwnAccountRepertoire,
} from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cardsOf, repertoireCards } from './repertoire-cards';

const server = vi.hoisted(() => ({
  rows: vi.fn<(account: unknown) => Promise<unknown>>(),
  day: vi.fn<(account: unknown) => Promise<unknown>>(),
}));

// The request-cached reads of the session account's repertoires and rows.
vi.mock('./training', () => ({
  trainedRows: server.rows,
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
  action: null,
  standing: STANDING,
  masteredShare: null,
  ...over,
});

const own = (
  id: string,
  name: string,
  over: Partial<OwnAccountRepertoire> = {},
): OwnAccountRepertoire => ({
  kind: 'own',
  id,
  name,
  side: 'white',
  variations: 1,
  moves: 5,
  graph: ITALIAN,
  updatedAt: NOW,
  forkCoachName: null,
  assignedTo: 0,
  ...over,
});

const CARO_KANN: AssignedAccountRepertoire = {
  kind: 'assigned',
  id: 'x',
  name: 'Caro-Kann',
  side: 'black',
  variations: 2,
  moves: 30,
  graph: emptyGraph('black'),
  coachName: 'R. Vaitkus',
  deadline: null,
  badges: { overdue: false, paused: true, updated: false },
};

describe('cardsOf', () => {
  it('puts the cards in the domain’s card order: Today’s rows, then teaching material by name', () => {
    const cards = cardsOf(
      [
        own('t2', 'Zeta', { assignedTo: 2 }),
        own('a', 'Alpha'),
        own('b', 'Beta'),
        own('t1', 'Eta', { assignedTo: 1 }),
      ],
      [row('b', { due: 2, action: { kind: 'review', count: 2 } }), row('a')],
    );
    expect(cards.map((c) => [c.id, c.training === null])).toEqual([
      ['b', false],
      ['a', false],
      ['t1', true],
      ['t2', true],
    ]);
  });

  it('shows each card’s split position', () => {
    const cards = cardsOf(
      [own('a', 'Alpha'), own('t', 'Teach', { graph: SICILIAN }), CARO_KANN],
      [row('a'), row('x')],
    );
    expect(cards.map((c) => c.splitKey)).toEqual([
      splitPosition(ITALIAN),
      START_KEY,
      splitPosition(SICILIAN),
    ]);
    expect(splitPosition(ITALIAN)).not.toBe(START_KEY);
    expect(splitPosition(SICILIAN)).not.toBe(splitPosition(ITALIAN));
  });

  it('names each card’s opening from its graph (R-258)', () => {
    const cards = cardsOf(
      [own('a', 'Alpha'), own('t', 'Teach', { graph: SICILIAN }), CARO_KANN],
      [row('a'), row('x')],
    );
    // The Caro-Kann assignment's graph is empty: no opening is named.
    expect(cards.map((c) => c.opening)).toEqual([
      'Italian Game',
      null,
      'Sicilian Defense',
    ]);
  });

  it('gives an own repertoire its facts and counts, and no graph', () => {
    const [card] = cardsOf(
      [own('a', 'Alpha', { forkCoachName: 'R. Vaitkus' })],
      [row('a')],
    );
    expect(card).toEqual({
      id: 'a',
      name: 'Alpha',
      side: 'white',
      splitKey: splitPosition(ITALIAN),
      opening: 'Italian Game',
      variations: 1,
      moves: 5,
      facts: {
        kind: 'own',
        updatedAt: NOW,
        forkCoachName: 'R. Vaitkus',
        assignedTo: 0,
      },
      training: {
        standing: STANDING,
        masteredShare: null,
        due: 0,
        action: null,
      },
    });
  });

  it('gives teaching material its assignee count', () => {
    const [card] = cardsOf([own('t', 'Teach', { assignedTo: 2 })], []);
    expect(card?.facts).toEqual({
      kind: 'own',
      updatedAt: NOW,
      forkCoachName: null,
      assignedTo: 2,
    });
  });

  it('gives an assignment its coach, deadline and badges', () => {
    const [card] = cardsOf([CARO_KANN], [row('x')]);
    expect(card).toMatchObject({
      id: 'x',
      name: 'Caro-Kann',
      side: 'black',
      variations: 2,
      moves: 30,
      splitKey: START_KEY,
    });
    expect(card?.facts).toEqual({
      kind: 'assigned',
      coachName: 'R. Vaitkus',
      deadline: null,
      badges: { overdue: false, paused: true, updated: false },
      late: null,
    });
  });

  it('gives an assignment its late deadline estimate, an own card none (R-317)', () => {
    const late = {
      kind: 'late',
      daysLate: 2,
      raise: { perDay: 2, daysLate: 0 },
    } as const;
    const seen: string[] = [];
    const cards = cardsOf(
      [CARO_KANN, own('a', 'Alpha')],
      [row('x'), row('a')],
      (r) => {
        seen.push(r.id);
        return late;
      },
    );
    expect(cards[0]?.facts).toMatchObject({ kind: 'assigned', late });
    expect(cards[1]?.facts).not.toHaveProperty('late');
    expect(seen).toEqual(['x']);
  });

  it('carries a row’s standing, mastered share, due and action as the card’s training, nothing else (R-273, R-322)', () => {
    const learn = row('a', {
      action: { kind: 'learn', variationId: 'c1' },
      masteredShare: 8,
    });
    const [card] = cardsOf([own('a', 'Alpha')], [learn]);
    expect(card?.training).toEqual({
      standing: STANDING,
      masteredShare: 8,
      due: 0,
      action: { kind: 'learn', variationId: 'c1' },
    });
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

describe('repertoireCards', () => {
  beforeEach(() => {
    server.day.mockResolvedValue({
      repertoires: [own('a', 'Alpha'), own('t', 'Teach'), CARO_KANN],
    });
    server.rows.mockResolvedValue([row('x'), row('a')]);
  });

  it('reads the session account’s repertoires and rows into cards', async () => {
    const cards = await repertoireCards(ACCOUNT);
    expect(cards.map((c) => [c.id, c.training === null])).toEqual([
      ['x', false],
      ['a', false],
      ['t', true],
    ]);
    for (const loader of [server.day, server.rows])
      expect(loader).toHaveBeenCalledWith(ACCOUNT);
  });

  it('estimates an assignment’s deadline from the training day, in Vilnius days (R-317)', async () => {
    // Two variations not started, one a day, the deadline today: the
    // second is learned tomorrow, one day late; two a day is in time.
    const twoLines = graph('1. e4 e5 2. Nf3 *\n\n1. e4 c5 2. Nf3 *');
    const assigned = {
      ...CARO_KANN,
      graph: twoLines,
      deadline: '2026-11-30',
      badges: { overdue: false, paused: false, updated: false },
    };
    server.day.mockResolvedValue({
      repertoires: [assigned],
      day: {
        repertoires: [{ id: 'x', graph: twoLines, paused: false }],
        tracked: new Set(),
        allowance: allowanceOf({ variationsPerDay: 1 }),
        openVariations: new Map(),
      },
      now: NOW,
    });
    server.rows.mockResolvedValue([row('x')]);
    const [card] = await repertoireCards(ACCOUNT);
    expect(card?.facts).toMatchObject({
      late: { kind: 'late', daysLate: 1, raise: { perDay: 2, daysLate: 0 } },
    });
  });
});
