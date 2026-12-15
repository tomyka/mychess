// @vitest-environment node
import { PGN_LIMITS } from '@mychess/chess';
import type { GameSyncResult } from '@mychess/db';
import type { Account, GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_GAMES } from '../lib/routes';
import {
  addGames,
  flipGameSide,
  myGame,
  gameFamilies,
  myGames,
  myGameSpeeds,
  removeGame,
  switchGamePlayed,
  type AddGamesOutcome,
  type AddGamesSummary,
} from './imported-games';

const NOW = new Date('2026-12-01T09:00:00Z');
const DB = { name: 'the db' };
const ID = '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4';

const db = vi.hoisted(() => ({
  rate: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  add: vi.fn<
    (
      db: unknown,
      playerId: string,
      games: readonly GameToStore[],
      now: Date,
    ) => Promise<{
      added: number;
      duplicates: number;
      notStored: readonly number[];
    }>
  >(),
  count: vi.fn<(...args: unknown[]) => Promise<number>>(),
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  openings:
    vi.fn<
      (...args: unknown[]) => Promise<{ opening: string; games: number }[]>
    >(),
  speeds: vi.fn<(...args: unknown[]) => Promise<string[]>>(),
  get: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  setSide: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  setPlayed: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  remove: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  trace: vi.fn<(...args: unknown[]) => Promise<GameSyncResult>>(),
}));

vi.mock('@mychess/db', () => ({
  addImportedGames: db.add,
  countImportedGames: db.count,
  countRateLimited: db.rate,
  deleteImportedGame: db.remove,
  getImportedGame: db.get,
  listImportedGames: db.list,
  openingCounts: db.openings,
  playerGameSpeeds: db.speeds,
  setImportedGameSide: db.setSide,
  setImportedGamePlayed: db.setPlayed,
  syncGameTraining: db.trace,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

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

const NAMES = ['Rokas'];

const mine = (
  white: string,
  black: string,
  moves = '1. e4 e5 2. Nf3 Nc6',
): string =>
  `[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n\n${moves} 1-0`;

const MINE = mine('Rokas', 'Opponent');
const OTHERS = mine('White', 'Black', '1. d4 d5 2. c4 e6');
const ILLEGAL = mine('Rokas', 'Opponent', '1. e4 e5 2. Ke4');

const stored = (call: number): readonly GameToStore[] =>
  db.add.mock.calls[call]?.[2] ?? [];

async function summaryOf(
  input: unknown,
  names: readonly string[] = NAMES,
): Promise<AddGamesSummary> {
  const outcome: AddGamesOutcome = await addGames(ACCOUNT, input, NOW, names);
  if (!outcome.ok) throw new Error(outcome.refusal.reason);
  return outcome.summary;
}

async function refusalOf(
  input: unknown,
): Promise<{ reason: string; limit?: number }> {
  const outcome = await addGames(ACCOUNT, input, NOW, NAMES);
  if (outcome.ok) throw new Error('expected a refusal');
  return outcome.refusal;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.rate.mockResolvedValue({ ok: true });
  db.add.mockImplementation((_db, _player, games) =>
    Promise.resolve({ added: games.length, duplicates: 0, notStored: [] }),
  );
  db.count.mockResolvedValue(10);
  db.trace.mockResolvedValue({ traced: 0, changed: 0 });
});

describe('addGames and real games in training (R-315)', () => {
  it('applies the new games’ mistakes once they are stored', async () => {
    await summaryOf({ text: MINE, side: 'auto' });
    expect(db.trace).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', NOW);
    const stored = db.add.mock.invocationCallOrder[0] ?? Infinity;
    const traced = db.trace.mock.invocationCallOrder[0] ?? -Infinity;
    expect(stored).toBeLessThan(traced);
  });
});

describe('addGames input', () => {
  it('refuses a text that is not a string', async () => {
    expect((await refusalOf({ text: 5, side: 'auto' })).reason).toBe(
      'pgn.unreadable',
    );
    expect(db.add).not.toHaveBeenCalled();
  });

  it('refuses a side outside auto, white and black', async () => {
    expect((await refusalOf({ text: MINE, side: 'both' })).reason).toBe(
      'pgn.unreadable',
    );
  });

  it('refuses a text over the limit as too large', async () => {
    const text = 'x'.repeat(PGN_LIMITS.bytes * 2 + 1);
    expect((await refusalOf({ text, side: 'auto' })).reason).toBe(
      'pgn.tooLarge',
    );
    expect(db.add).not.toHaveBeenCalled();
  });
});

describe('addGames rate limit', () => {
  it('refuses over the limit and stores nothing', async () => {
    db.rate.mockResolvedValue({
      ok: false,
      refusal: { reason: 'games.tooManyUploads', limit: 10 },
    });
    expect(await refusalOf({ text: MINE, side: 'auto' })).toEqual({
      reason: 'games.tooManyUploads',
      limit: 10,
    });
    expect(db.add).not.toHaveBeenCalled();
  });

  it('counts the account on its own key', async () => {
    await summaryOf({ text: MINE, side: 'auto' });
    expect(db.rate).toHaveBeenCalledWith(
      DB,
      'games-add:rokas',
      expect.objectContaining({ reason: 'games.tooManyUploads' }),
      NOW,
    );
  });
});

describe('addGames reading', () => {
  it('stores the game matching a name and lists the other as unknown', async () => {
    const summary = await summaryOf({
      text: `${MINE}\n\n${OTHERS}`,
      side: 'auto',
    });
    expect(stored(0)).toHaveLength(1);
    expect(stored(0)[0]?.value.side).toBe('white');
    expect(summary.notStored).toEqual([
      {
        game: 2,
        players: { white: 'White', black: 'Black' },
        reason: 'game.sideUnknown',
      },
    ]);
    expect(summary.added).toBe(1);
  });

  it('passes a no valid games refusal through', async () => {
    expect(await refusalOf({ text: 'nonsense', side: 'white' })).toEqual({
      reason: 'pgn.noValidGames',
    });
  });

  it('passes a limit refusal through with its limit', async () => {
    const text = Array.from({ length: PGN_LIMITS.games + 1 }, () => MINE).join(
      '\n\n',
    );
    expect(await refusalOf({ text, side: 'white' })).toEqual({
      reason: 'pgn.tooManyGames',
      limit: PGN_LIMITS.games,
    });
    expect(db.add).not.toHaveBeenCalled();
  });

  it('lists a game readGames skipped with its number and reason only', async () => {
    const summary = await summaryOf({
      text: `${ILLEGAL}\n\n${MINE}`,
      side: 'white',
    });
    expect(summary.notStored).toEqual([
      { game: 1, players: null, reason: 'pgn.illegalMove' },
    ]);
    expect(stored(0)).toHaveLength(1);
  });
});

describe('addGames storing', () => {
  it('reports what the db added and found duplicate', async () => {
    db.add.mockResolvedValue({ added: 1, duplicates: 1, notStored: [] });
    db.count.mockResolvedValue(4_990);
    const summary = await summaryOf({
      text: `${MINE}\n\n${mine('Rokas', 'Other', '1. c4 c5')}`,
      side: 'auto',
    });
    expect(summary).toEqual({
      added: 1,
      duplicates: 1,
      notStored: [],
      slotsLeft: 10,
    });
  });

  it('offers the db the ready games and lists the ones it left out by number', async () => {
    const texts = [
      mine('Rokas', 'Opponent', '1. e4 e5'),
      mine('Nobody', 'Stranger', '1. d4 d5'),
      mine('Rokas', 'Second', '1. c4 c5'),
      mine('Rokas', 'Third', '1. Nf3 Nf6'),
    ];
    db.add.mockResolvedValue({ added: 1, duplicates: 1, notStored: [1, 4] });
    db.count.mockResolvedValue(5_000);
    const summary = await summaryOf({ text: texts.join('\n\n'), side: 'auto' });
    expect(stored(0).map((g) => g.game)).toEqual([1, 3, 4]);
    expect(summary.notStored).toEqual([
      {
        game: 1,
        players: { white: 'Rokas', black: 'Opponent' },
        reason: 'games.limitReached',
        limit: 5_000,
      },
      {
        game: 2,
        players: { white: 'Nobody', black: 'Stranger' },
        reason: 'game.sideUnknown',
      },
      {
        game: 4,
        players: { white: 'Rokas', black: 'Third' },
        reason: 'games.limitReached',
        limit: 5_000,
      },
    ]);
    expect(summary.slotsLeft).toBe(0);
  });
});

const ROW = {
  id: ID,
  source: 'pgn',
  white: 'Rokas',
  black: 'Opponent',
  result: '1-0',
  side: 'white',
  playedOn: null,
  event: '',
  eco: null,
  played: 'otb',
  timeControl: null,
};

describe('myGames', () => {
  it('maps the outcome and asks for every page shown', async () => {
    db.list.mockResolvedValue({
      games: [ROW, { ...ROW, side: 'black' }],
      total: 40,
    });
    const page = await myGames(ACCOUNT, {
      side: 'white',
      outcome: 'win',
      q: 'najdorf',
      opening: 'Sicilian Defense',
      played: 'otb',
      speed: 'blitz',
      page: 2,
    });
    expect(page.total).toBe(40);
    expect(page.games.map((g) => g.outcome)).toEqual(['win', 'loss']);
    expect(db.list).toHaveBeenCalledWith(
      DB,
      'rokas',
      {
        side: 'white',
        outcome: 'win',
        search: 'najdorf',
        family: 'Sicilian Defense',
        played: 'otb',
        speed: 'blitz',
      },
      { offset: 0, limit: 50 },
    );
  });

  it('reads each game its speed from its time control and where it was played (R-312)', async () => {
    db.list.mockResolvedValue({
      games: [
        { ...ROW, timeControl: '180+2' },
        { ...ROW, timeControl: '-', played: 'online' },
        ROW,
        { ...ROW, played: 'online' },
      ],
      total: 4,
    });
    const page = await myGames(ACCOUNT, ALL_GAMES);
    expect(page.games.map((g) => g.speed)).toEqual([
      'blitz',
      'correspondence',
      'classical',
      'unknown',
    ]);
  });
});

describe('gameFamilies (#484)', () => {
  it('folds opening names into families, A to Z, with their games', async () => {
    db.openings.mockResolvedValue([
      { opening: 'Sicilian Defense: Najdorf Variation', games: 3 },
      { opening: 'Italian Game', games: 2 },
      { opening: 'Sicilian Defense', games: 1 },
      { opening: 'caro-Kann Defense: Advance', games: 4 },
      { opening: ': nothing before', games: 5 },
    ]);
    expect(await gameFamilies(ACCOUNT)).toEqual([
      { family: 'caro-Kann Defense', games: 4 },
      { family: 'Italian Game', games: 2 },
      { family: 'Sicilian Defense', games: 4 },
    ]);
    expect(db.openings).toHaveBeenCalledWith(DB, 'rokas');
  });

  it('is empty without openings', async () => {
    db.openings.mockResolvedValue([]);
    expect(await gameFamilies(ACCOUNT)).toEqual([]);
  });
});

describe('myGameSpeeds (R-313)', () => {
  it("is the speeds of the account's games, for the speed filter", async () => {
    db.speeds.mockResolvedValue(['blitz', 'classical']);
    expect(await myGameSpeeds(ACCOUNT)).toEqual(['blitz', 'classical']);
    expect(db.speeds).toHaveBeenCalledWith(DB, 'rokas');
  });
});

describe('myGame', () => {
  it('is null without a row', async () => {
    db.get.mockResolvedValue(undefined);
    expect(await myGame(ACCOUNT, ID)).toBeNull();
    expect(db.get).toHaveBeenCalledWith(DB, 'rokas', ID);
  });

  it('adds the outcome and the positions of the stored game', async () => {
    db.get.mockResolvedValue({ ...ROW, pgn: MINE });
    const view = await myGame(ACCOUNT, ID);
    expect(view?.outcome).toBe('win');
    expect(view?.positions).toHaveLength(5);
    expect(view?.positions[1]?.san).toBe('e4');
  });

  it("carries the source's own id for the game", async () => {
    db.get.mockResolvedValue({
      ...ROW,
      pgn: MINE,
      source: 'lichess',
      sourceGameId: 'AbCd1234',
    });
    const view = await myGame(ACCOUNT, ID);
    expect(view?.source).toBe('lichess');
    expect(view?.sourceGameId).toBe('AbCd1234');
  });

  it('has only the start position when the pgn cannot be read', async () => {
    db.get.mockResolvedValue({ ...ROW, pgn: 'nonsense' });
    const view = await myGame(ACCOUNT, ID);
    expect(view?.positions).toHaveLength(1);
  });
});

describe('flipGameSide', () => {
  it('flips white to black', async () => {
    db.get.mockResolvedValue({ ...ROW, pgn: MINE });
    db.setSide.mockResolvedValue(true);
    expect(await flipGameSide(ACCOUNT, ID)).toBe(true);
    expect(db.setSide).toHaveBeenCalledWith(DB, 'rokas', ID, 'black');
  });

  it('flips black to white', async () => {
    db.get.mockResolvedValue({ ...ROW, side: 'black', pgn: MINE });
    db.setSide.mockResolvedValue(true);
    await flipGameSide(ACCOUNT, ID);
    expect(db.setSide).toHaveBeenCalledWith(DB, 'rokas', ID, 'white');
  });

  it('is false without a row and writes nothing', async () => {
    db.get.mockResolvedValue(undefined);
    expect(await flipGameSide(ACCOUNT, ID)).toBe(false);
    expect(db.setSide).not.toHaveBeenCalled();
  });
});

describe('switchGamePlayed (#486)', () => {
  it('switches over the board to online', async () => {
    db.get.mockResolvedValue({ ...ROW, played: 'otb', pgn: MINE });
    db.setPlayed.mockResolvedValue(true);
    expect(await switchGamePlayed(ACCOUNT, ID)).toBe(true);
    expect(db.setPlayed).toHaveBeenCalledWith(DB, 'rokas', ID, 'online');
  });

  it('switches online to over the board', async () => {
    db.get.mockResolvedValue({ ...ROW, played: 'online', pgn: MINE });
    db.setPlayed.mockResolvedValue(true);
    await switchGamePlayed(ACCOUNT, ID);
    expect(db.setPlayed).toHaveBeenCalledWith(DB, 'rokas', ID, 'otb');
  });

  it('is false without a row and writes nothing', async () => {
    db.get.mockResolvedValue(undefined);
    expect(await switchGamePlayed(ACCOUNT, ID)).toBe(false);
    expect(db.setPlayed).not.toHaveBeenCalled();
  });
});

describe('removeGame', () => {
  it('passes the delete through', async () => {
    db.remove.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await removeGame(ACCOUNT, ID)).toBe(true);
    expect(await removeGame(ACCOUNT, ID)).toBe(false);
    expect(db.remove).toHaveBeenCalledWith(DB, 'rokas', ID);
  });
});
