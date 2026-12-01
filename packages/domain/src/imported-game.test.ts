import { describe, expect, it } from 'vitest';
import {
  GAMES_PER_PLAYER_MAX,
  GAME_PGN_MAX_BYTES,
  importedGameFromRead,
  ownGameNames,
  resolveSide,
  importedGameSchema,
  roomLeft,
} from './imported-game';

const read = {
  game: 1,
  pgn: '[White "Rokas"]\n\n1. e4 e5 *',
  headers: {
    White: 'Rokas',
    Black: 'Ana',
    Result: '1-0',
    Date: '2024.03.15',
    Event: 'Club',
    ECO: 'C20',
    Opening: "King's Pawn Game",
  },
  moves: ['e4', 'e5'],
};

describe('resolveSide', () => {
  it('uses the choice when it is a side', () => {
    expect(resolveSide(read.headers, 'black', [])).toEqual({
      ok: true,
      value: 'black',
    });
  });
  it('matches the names for auto, and refuses when none matches', () => {
    expect(resolveSide(read.headers, 'auto', ['rokas'])).toEqual({
      ok: true,
      value: 'white',
    });
    expect(resolveSide(read.headers, 'auto', ['someone'])).toEqual({
      ok: false,
      refusal: { reason: 'game.sideUnknown' },
    });
  });
});

describe('ownGameNames', () => {
  it('is the display name alone without a Lichess name', () => {
    expect(ownGameNames({ displayName: 'Rokas' }, null)).toEqual(['Rokas']);
  });
  it('adds the Lichess name', () => {
    expect(ownGameNames({ displayName: 'Rokas' }, 'rokas_li')).toEqual([
      'Rokas',
      'rokas_li',
    ]);
  });
});

describe('roomLeft', () => {
  it('is what is left under the cap', () => {
    expect(roomLeft(10)).toBe(GAMES_PER_PLAYER_MAX - 10);
    expect(roomLeft(GAMES_PER_PLAYER_MAX - 2)).toBe(2);
  });
  it('is never negative', () => {
    expect(roomLeft(GAMES_PER_PLAYER_MAX)).toBe(0);
    expect(roomLeft(GAMES_PER_PLAYER_MAX + 3)).toBe(0);
  });
  it('caps at 5,000', () => {
    expect(GAMES_PER_PLAYER_MAX).toBe(5000);
  });
});

describe('importedGameFromRead', () => {
  it('builds the stored fields from the headers', () => {
    const game = importedGameFromRead(read, 'white', 'pgn');
    expect(game).toEqual({
      ok: true,
      value: {
        source: 'pgn',
        sourceGameId: null,
        pgn: read.pgn,
        white: 'Rokas',
        black: 'Ana',
        result: '1-0',
        playedOn: '2024-03-15',
        event: 'Club',
        eco: 'C20',
        opening: "King's Pawn Game",
        side: 'white',
      },
    });
  });

  it('falls back for missing or partial headers', () => {
    const game = importedGameFromRead(
      { ...read, headers: { Date: '2024.??.??' }, moves: ['e4', 'e5'] },
      'black',
      'pgn',
    );
    if (!game.ok) throw new Error('expected a game');
    expect(game.value.white).toBe('?');
    expect(game.value.result).toBe('*');
    expect(game.value.playedOn).toBeNull();
    expect(game.value.event).toBe('?');
    expect(game.value.opening).toBe("King's Pawn Game");
    expect(game.value.eco).toBe('C20');
  });

  it.each([
    ['2024.02.30', null],
    ['2024.00.00', null],
    ['2024.??.??', null],
    ['2023.02.29', null],
    ['2024.02.29', '2024-02-29'],
  ])('reads the date %s as %s and still stores the game', (date, expected) => {
    const game = importedGameFromRead(
      { ...read, headers: { ...read.headers, Date: date } },
      'white',
      'pgn',
    );
    expect(game.ok).toBe(true);
    expect(game.ok && game.value.playedOn).toBe(expected);
  });

  it('refuses a game over the size cap and text with control characters', () => {
    const big = { ...read, pgn: 'x'.repeat(GAME_PGN_MAX_BYTES + 1) };
    expect(importedGameFromRead(big, 'white', 'pgn')).toEqual({
      ok: false,
      refusal: { reason: 'game.tooLong' },
    });
    const bad = { ...read, headers: { ...read.headers, White: 'a‮b' } };
    expect(importedGameFromRead(bad, 'white', 'pgn')).toEqual({
      ok: false,
      refusal: { reason: 'game.invalid' },
    });
  });

  it('refuses a name over 200 characters', () => {
    const long = {
      ...read,
      headers: { ...read.headers, Event: 'e'.repeat(201) },
    };
    expect(importedGameFromRead(long, 'white', 'pgn')).toEqual({
      ok: false,
      refusal: { reason: 'game.invalid' },
    });
  });

  it('is what the schema accepts', () => {
    const game = importedGameFromRead(read, 'white', 'pgn');
    if (!game.ok) throw new Error('expected a game');
    expect(importedGameSchema.safeParse(game.value).success).toBe(true);
  });
});
