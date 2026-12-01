import { describe, expect, it } from 'vitest';
import { readGames, readSingleGame, storedMainLine } from './read-games';

const GAME_1 = `[Event "Club"]
[White "Rokas"]
[Black "Ana"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 1-0`;

const GAME_2 = `[Event "Club"]
[White "Ana"]
[Black "Rokas"]
[Result "0-1"]

1. d4 d5 0-1`;

describe('readGames', () => {
  it('reads each game with its own text, headers and main line', () => {
    const read = readGames(`${GAME_1}\n\n${GAME_2}\n`);
    if (!read.ok) throw new Error('expected games');
    expect(read.value.skipped).toEqual([]);
    expect(read.value.games).toHaveLength(2);
    const [first, second] = read.value.games;
    expect(first?.game).toBe(1);
    expect(first?.headers).toMatchObject({ White: 'Rokas' });
    expect(first?.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(first?.pgn).toContain('[White "Rokas"]');
    expect(first?.pgn).not.toContain('[White "Ana"]');
    expect(second?.moves).toEqual(['d4', 'd5']);
  });

  it('keeps only the main line when a game has a sideline', () => {
    const read = readGames(`[Event "x"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *`);
    if (!read.ok) throw new Error('expected games');
    expect(read.value.games[0]?.moves).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('lists a game it cannot use and keeps the rest', () => {
    const read = readGames(
      `${GAME_1}\n\n[Event "bad"]\n\n1. e4 e4 *\n\n${GAME_2}`,
    );
    if (!read.ok) throw new Error('expected games');
    expect(read.value.games.map((g) => g.game)).toEqual([1, 3]);
    expect(read.value.skipped).toEqual([
      { game: 2, reason: 'pgn.illegalMove', san: 'e4' },
    ]);
  });

  it('skips a game with no moves and one from a custom position', () => {
    const read = readGames(
      `[Event "empty"]\n\n*\n\n[Event "fen"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/4K3/4k3 w - - 0 1"]\n\n1. Kd2 *\n\n${GAME_1}`,
    );
    if (!read.ok) throw new Error('expected games');
    expect(read.value.skipped.map((s) => [s.game, s.reason])).toEqual([
      [1, 'pgn.noMoves'],
      [2, 'game.customStart'],
    ]);
    expect(read.value.games.map((g) => g.game)).toEqual([3]);
  });

  it('refuses over the upload limits and when nothing is usable', () => {
    expect(readGames('x'.repeat(2 * 1024 * 1024 + 1))).toEqual({
      ok: false,
      refusal: { reason: 'pgn.tooLarge', limit: 2 * 1024 * 1024 },
    });
    expect(readGames('[Event "x"]\n\n1. e4 e4 *')).toEqual({
      ok: false,
      refusal: { reason: 'pgn.noValidGames' },
    });
  });
});

describe('storedMainLine', () => {
  it('gives the main line of a stored game, sidelines left out', () => {
    const pgn = '[Event "x"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *';
    expect(storedMainLine(pgn)).toEqual({
      ok: true,
      value: ['e4', 'e5', 'Nf3'],
    });
  });

  it('reads a game with comments and move marks', () => {
    const pgn = GAME_1.replace(
      '1. e4 e5',
      '1. e4! {the king pawn [%cal Ge2e4]} e5',
    );
    expect(storedMainLine(pgn)).toEqual({
      ok: true,
      value: ['e4', 'e5', 'Nf3', 'Nc6'],
    });
  });

  it('refuses text that is not one readable game, with a reason', () => {
    expect(storedMainLine('')).toEqual({
      ok: false,
      refusal: { reason: 'pgn.unreadable' },
    });
    expect(storedMainLine('[Event "bad"\n\n1. e4 *')).toEqual({
      ok: false,
      refusal: { reason: 'pgn.unreadable' },
    });
    expect(storedMainLine(`${GAME_1}\n\n${GAME_2}`)).toEqual({
      ok: false,
      refusal: { reason: 'pgn.unreadable' },
    });
    expect(storedMainLine('[Event "x"]\n\n1. e4 e4 *')).toEqual({
      ok: false,
      refusal: { reason: 'pgn.illegalMove', san: 'e4' },
    });
  });
});

describe('readSingleGame', () => {
  it('reads the one game of the text under the number given', () => {
    const read = readSingleGame(`\n${GAME_1}\n`, 7);
    if (!read.ok) throw new Error('expected a game');
    expect(read.value.game).toBe(7);
    expect(read.value.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(read.value.headers).toMatchObject({ White: 'Rokas' });
    expect(read.value.pgn).toBe(GAME_1);
  });

  it('carries the reason of an illegal move, with the number given', () => {
    expect(readSingleGame('[Event "x"]\n\n1. e5 *', 3)).toEqual({
      ok: false,
      refusal: { game: 3, reason: 'pgn.illegalMove', san: 'e5' },
    });
  });

  it('skips a game without moves', () => {
    expect(readSingleGame('[Event "x"]\n\n*', 2)).toEqual({
      ok: false,
      refusal: { game: 2, reason: 'pgn.noMoves' },
    });
  });

  it('skips a game from a custom position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(readSingleGame(`[FEN "${fen}"]\n\n1. e4 *`, 4)).toEqual({
      ok: false,
      refusal: { game: 4, reason: 'game.customStart' },
    });
  });

  it('skips blank text as unreadable', () => {
    expect(readSingleGame('  \n ', 5)).toEqual({
      ok: false,
      refusal: { game: 5, reason: 'pgn.unreadable' },
    });
  });

  it('skips a text of several games as unreadable', () => {
    expect(readSingleGame(`${GAME_1}\n\n${GAME_2}`, 6)).toEqual({
      ok: false,
      refusal: { game: 6, reason: 'pgn.unreadable' },
    });
  });
});
