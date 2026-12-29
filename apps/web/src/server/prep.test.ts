// @vitest-environment node
// The Prepare panel's rows (R-326, R-327): the request parsed with zod, the
// session account's repertoires read, and chess's families named for the
// browser.
import {
  addVariation,
  emptyGraph,
  START_KEY,
  type RepertoireGraph,
} from '@mychess/chess';
import type { TrainingSnapshot } from '@mychess/db';
import { FOUND_GAMES_LIMIT, type Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { graphOf, LONDON, TAIMANOV } from '../../test/fixtures/repertoires';
import { prepRows, type PrepRow } from './prep';

const DB = { name: 'the db' };
const NOW = new Date('2026-12-23T08:00:00Z');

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
}));

vi.mock('@mychess/db', () => ({ trainingSnapshot: server.snapshot }));
vi.mock('./db', () => ({ getDb: () => DB }));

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

/** A snapshot of the repertoires the account trains, from their PGN. */
function snapshotOf(
  entries: readonly { id: string; pgn: string; side: 'white' | 'black' }[],
): Pick<TrainingSnapshot, 'entries'> {
  return snapshotOfGraphs(
    entries.map(({ id, pgn, side }) => ({ id, graph: graphOf(pgn, side) })),
  );
}

/** A snapshot of the repertoires the account trains, from their graphs. */
function snapshotOfGraphs(
  entries: readonly { id: string; graph: RepertoireGraph }[],
): Pick<TrainingSnapshot, 'entries'> {
  return {
    entries: entries.map(({ id, graph }, position) => ({
      kind: 'own',
      deadline: null,
      position,
      repertoire: { id, graph, paused: false },
      name: id,
      side: graph.side,
      coachName: null,
    })),
  };
}

/** A repertoire of `side` holding only an empty variation at the start (#527). */
const emptyStart = (side: 'white' | 'black'): RepertoireGraph =>
  addVariation(emptyGraph(side), START_KEY).graph;

const LONDON_ONLY = snapshotOf([{ id: 'london', pgn: LONDON, side: 'white' }]);
const TAIMANOV_ONLY = snapshotOf([
  { id: 'taimanov', pgn: TAIMANOV, side: 'black' },
]);

beforeEach(() => {
  server.snapshot.mockReset().mockResolvedValue(LONDON_ONLY);
});

/** The opponent's games against the Player's White, by code and name. */
const GAMES = [
  { eco: 'D00', opening: "Queen's Pawn Game", count: 2 },
  { eco: 'A80', opening: 'Dutch Defense', count: 1 },
  { eco: 'B12', opening: 'Caro-Kann Defense: Advance Variation', count: 1 },
  { eco: null, opening: null, count: 1 },
];

const rowsOf = async (input: unknown): Promise<readonly PrepRow[]> => {
  const state = await prepRows(ROKAS, input, NOW);
  if (state.kind !== 'rows') throw new Error(state.refusal);
  return state.rows;
};

describe('prepRows', () => {
  it('reads every repertoire the session account trains, own and assigned, as of now', async () => {
    await prepRows(ROKAS, { side: 'white', games: GAMES }, NOW);
    expect(server.snapshot).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      { kind: 'all' },
      NOW,
    );
  });

  it("gives the opponent's families largest first, each with its share, the Player's lines, its flag, and Other last", async () => {
    const state = await prepRows(ROKAS, { side: 'white', games: GAMES }, NOW);
    expect(state).toMatchObject({
      kind: 'rows',
      side: 'white',
      source: 'games',
    });
    const rows = await rowsOf({ side: 'white', games: GAMES });
    expect(rows.map((r) => [r.family, r.share])).toEqual([
      ["Queen's Pawn Game", 2 / 5],
      ['Caro-Kann Defense', 1 / 5],
      ['Dutch Defense', 1 / 5],
      [null, 1 / 5],
    ]);
    const [queens, caro, dutch, other] = rows;
    expect(queens).toMatchObject({
      // The London's first variation, titled as on its page by its opening.
      lines: ["Queen's Pawn Game: Accelerated London System"],
      flag: null,
      notMet: false,
      checkable: true,
      ticked: true,
    });
    expect(queens?.entries).toHaveLength(1);
    // The London's 1. d4 avoids 1. e4: nothing to check, nothing flagged.
    expect(caro).toMatchObject({
      flag: null,
      notMet: true,
      checkable: false,
      ticked: false,
      entries: [],
      lines: [],
    });
    expect(dutch).toMatchObject({
      flag: { kind: 'after', line: '1. d4 f5' },
      notMet: false,
      checkable: false,
      ticked: false,
    });
    expect(other).toMatchObject({
      checkable: false,
      ticked: false,
      flag: null,
      unmatched: false,
    });
  });

  it("names families by the games' Lichess names; a name the table lacks is unmatched (#529)", async () => {
    server.snapshot.mockResolvedValue(TAIMANOV_ONLY);
    const rows = await rowsOf({
      side: 'black',
      games: [
        { eco: 'C42', opening: 'Russian Game', count: 2 },
        { eco: null, opening: 'Nowhere Opening', count: 1 },
      ],
    });
    expect(rows.map((r) => [r.family, r.unmatched])).toEqual([
      ['Russian Game', false],
      ['Nowhere Opening', true],
    ]);
    // The Taimanov meets 1. e4 where Black is to move: its own 1... c5.
    expect(rows[0]).toMatchObject({ flag: null, checkable: true });
    expect(rows[0]?.entries).toHaveLength(1);
    expect(rows[1]).toMatchObject({
      flag: null,
      notMet: false,
      entries: [],
      checkable: false,
      ticked: false,
    });
  });

  it('flags a family with no repertoire of the side at all', async () => {
    server.snapshot.mockResolvedValue(TAIMANOV_ONLY);
    const [queens] = await rowsOf({ side: 'white', games: GAMES.slice(0, 1) });
    expect(queens).toMatchObject({
      family: "Queen's Pawn Game",
      flag: { kind: 'noRepertoire' },
      checkable: false,
    });
  });

  it('flags no repertoire when the side holds only an empty start variation (#527)', async () => {
    server.snapshot.mockResolvedValue(
      snapshotOfGraphs([{ id: 'empty', graph: emptyStart('white') }]),
    );
    const sicilian = { eco: 'B90', opening: null, count: 1 };
    const [row] = await rowsOf({ side: 'white', games: [sicilian] });
    expect(row).toMatchObject({
      family: 'Sicilian Defense',
      flag: { kind: 'noRepertoire' },
      notMet: false,
      checkable: false,
      ticked: false,
    });
  });

  it("names White's first move when the side's lines are rooted elsewhere (#527)", async () => {
    // A London rooted after 1. d4 d5 beside an empty start variation.
    const rooted = graphOf(
      '[FEN "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2"]\n\n2. Bf4 Nf6 *',
      'white',
    );
    server.snapshot.mockResolvedValue(
      snapshotOfGraphs([
        { id: 'empty', graph: emptyStart('white') },
        { id: 'rooted', graph: rooted },
      ]),
    );
    const sicilian = { eco: 'B90', opening: null, count: 1 };
    const [row] = await rowsOf({ side: 'white', games: [sicilian] });
    expect(row).toMatchObject({
      flag: { kind: 'after', line: '1. e4' },
      notMet: false,
      checkable: false,
    });
  });

  it("lists the families the Player's repertoires cover, none ticked, with no share, when no game was found (R-327)", async () => {
    const state = await prepRows(ROKAS, { side: 'white', games: [] }, NOW);
    if (state.kind !== 'rows') throw new Error(state.refusal);
    expect(state.source).toBe('covered');
    expect(state.rows.length).toBeGreaterThan(0);
    for (const row of state.rows)
      expect(row).toMatchObject({
        share: null,
        flag: null,
        notMet: false,
        unmatched: false,
        checkable: true,
        ticked: false,
      });
    expect(state.rows.flatMap((r) => r.lines).toSorted()).toEqual([
      'London System',
      "Queen's Pawn Game: Accelerated London System",
    ]);
  });

  it('reads no repertoire of the other side', async () => {
    const state = await prepRows(ROKAS, { side: 'black', games: [] }, NOW);
    expect(state).toEqual({
      kind: 'rows',
      side: 'black',
      source: 'covered',
      rows: [],
    });
  });

  it('refuses a request the panel would never send, reading nothing', async () => {
    const game = GAMES[0];
    const many = Array.from({ length: FOUND_GAMES_LIMIT + 1 }, () => ({
      ...game,
      count: 1,
    }));
    for (const input of [
      null,
      'white',
      { side: 'red', games: [] },
      { side: 'white' },
      { side: 'white', games: {} },
      { side: 'white', games: [{ ...game, count: 0 }] },
      { side: 'white', games: [{ ...game, count: 1.5 }] },
      { side: 'white', games: [{ ...game, count: FOUND_GAMES_LIMIT + 1 }] },
      { side: 'white', games: [{ ...game, eco: 7 }] },
      { side: 'white', games: [{ ...game, opening: 'x'.repeat(201) }] },
      { side: 'white', games: many },
      // More games in all than a search lists.
      {
        side: 'white',
        games: [
          { ...game, count: FOUND_GAMES_LIMIT },
          { ...game, eco: 'A80', count: 1 },
        ],
      },
    ])
      expect(await prepRows(ROKAS, input, NOW)).toEqual({
        kind: 'refused',
        refusal: 'fide.prep.invalid',
      });
    expect(server.snapshot).not.toHaveBeenCalled();
  });

  it('takes a search’s worth of games', async () => {
    const rows = await rowsOf({
      side: 'white',
      games: [{ eco: 'D00', opening: null, count: FOUND_GAMES_LIMIT }],
    });
    expect(rows.map((r) => [r.family, r.share])).toEqual([
      ["Queen's Pawn Game", 1],
    ]);
  });
});
