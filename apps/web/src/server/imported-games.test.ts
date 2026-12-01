import { PGN_LIMITS } from '@mychess/chess';
import type { GameToStore } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addGames,
  flipGameSide,
  GAMES_PAGE_SIZE,
  myGame,
  myGames,
  ownGameNames,
  removeGame,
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
    ) => Promise<{ added: number; duplicates: number; notStored: number }>
  >(),
  count: vi.fn<(...args: unknown[]) => Promise<number>>(),
  list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  get: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  setSide: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  remove: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
}));

vi.mock('@mychess/db', () => ({
  addImportedGames: db.add,
  countImportedGames: db.count,
  countRateLimited: db.rate,
  deleteImportedGame: db.remove,
  getImportedGame: db.get,
  listImportedGames: db.list,
  setImportedGameSide: db.setSide,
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
    Promise.resolve({ added: games.length, duplicates: 0, notStored: 0 }),
  );
  db.count.mockResolvedValue(10);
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
      { game: 2, label: 'White vs Black', reason: 'game.sideUnknown' },
    ]);
    expect(summary.added).toBe(1);
  });

  it('stores every game for a chosen side', async () => {
    await summaryOf({ text: `${MINE}\n\n${OTHERS}`, side: 'black' });
    expect(stored(0).map((g) => g.value.side)).toEqual(['black', 'black']);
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
      { game: 1, label: '#1', reason: 'pgn.illegalMove' },
    ]);
    expect(stored(0)).toHaveLength(1);
  });

  it('refuses a game over the 64 KiB cap as too long', async () => {
    const huge = `[White "Rokas"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 e5 {${'c'.repeat(70 * 1024)}} 1-0`;
    const summary = await summaryOf({ text: huge, side: 'white' });
    expect(summary.notStored).toEqual([
      { game: 1, label: 'Rokas vs Opponent', reason: 'game.tooLong' },
    ]);
    expect(db.add).toHaveBeenCalledWith(DB, 'rokas', [], NOW);
  });

  it('keeps the not-stored entries in game order', async () => {
    const summary = await summaryOf({
      text: `${OTHERS}\n\n${ILLEGAL}\n\n${OTHERS}`,
      side: 'auto',
    });
    expect(summary.notStored.map((n) => n.game)).toEqual([1, 2, 3]);
  });
});

describe('addGames storing', () => {
  it('reports what the db added and found duplicate', async () => {
    db.add.mockResolvedValue({ added: 1, duplicates: 1, notStored: 0 });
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

  it('lists the last games not tried as over the cap', async () => {
    const texts = ['1. e4 e5', '1. d4 d5', '1. c4 c5', '1. Nf3 Nf6'].map((m) =>
      mine('Rokas', 'Opponent', m),
    );
    db.add.mockResolvedValue({ added: 2, duplicates: 0, notStored: 2 });
    db.count.mockResolvedValue(5_000);
    const summary = await summaryOf({ text: texts.join('\n\n'), side: 'auto' });
    expect(summary.notStored).toEqual([
      {
        game: 3,
        label: 'Rokas vs Opponent',
        reason: 'games.limitReached',
        limit: 5_000,
      },
      {
        game: 4,
        label: 'Rokas vs Opponent',
        reason: 'games.limitReached',
        limit: 5_000,
      },
    ]);
    expect(summary.slotsLeft).toBe(0);
  });
});

describe('ownGameNames', () => {
  it('is the display name alone without a Lichess name', () => {
    expect(ownGameNames(ACCOUNT, null)).toEqual(['Rokas']);
  });

  it('adds the Lichess name', () => {
    expect(ownGameNames(ACCOUNT, 'rokas_li')).toEqual(['Rokas', 'rokas_li']);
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
      page: 2,
    });
    expect(page.total).toBe(40);
    expect(page.games.map((g) => g.outcome)).toEqual(['win', 'loss']);
    expect(db.list).toHaveBeenCalledWith(
      DB,
      'rokas',
      { side: 'white', outcome: 'win' },
      { offset: 0, limit: GAMES_PAGE_SIZE * 2 },
    );
    expect(GAMES_PAGE_SIZE).toBe(25);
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

describe('removeGame', () => {
  it('passes the delete through', async () => {
    db.remove.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await removeGame(ACCOUNT, ID)).toBe(true);
    expect(await removeGame(ACCOUNT, ID)).toBe(false);
    expect(db.remove).toHaveBeenCalledWith(DB, 'rokas', ID);
  });
});
