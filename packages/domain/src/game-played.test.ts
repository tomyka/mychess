import { describe, expect, it } from 'vitest';
import { otherPlayed, playedOf } from './game-played';

describe('playedOf (#486)', () => {
  it('is online for a game from an account sync, whatever its tags', () => {
    expect(playedOf('lichess', {})).toBe('online');
    expect(playedOf('chesscom', { Site: 'Vilnius LTU' })).toBe('online');
  });

  it.each([
    ['https://lichess.org/AbCd1234'],
    ['http://lichess.org/AbCd1234'],
    ['https://lichess.org/AbCd1234/black'],
    ['https://lichess.org/AbCd1234wxyz'],
    ['https://www.lichess.org/AbCd1234/'],
    ['  https://lichess.org/AbCd1234  '],
  ])('is online for a PGN whose Site is one Lichess game (%s)', (site) => {
    expect(playedOf('pgn', { Site: site })).toBe('online');
  });

  it.each([
    ['https://www.chess.com/game/live/123456789'],
    ['https://www.chess.com/game/daily/123456'],
    ['https://www.chess.com/live/game/123456789'],
    ['https://chess.com/daily/game/42/'],
  ])('is online for a PGN whose Link is one Chess.com game (%s)', (link) => {
    expect(playedOf('pgn', { Site: 'Chess.com', Link: link })).toBe('online');
  });

  it.each([
    ['a city', { Site: 'Vilnius LTU' }],
    [
      'a Lichess broadcast',
      {
        Site: 'https://lichess.org/broadcast/lithuanian-open/round-1/AbCd1234',
      },
    ],
    [
      'a Lichess study',
      { Site: 'https://lichess.org/study/AbCd1234/EfGh5678' },
    ],
    [
      'a Chess.com event',
      {
        Site: 'Chess.com',
        Link: 'https://www.chess.com/events/2026-lithuanian-open',
      },
    ],
    ['Chess.com named without a game', { Site: 'Chess.com' }],
    ['a game id too short', { Site: 'https://lichess.org/AbCd123' }],
    ['another site', { Site: 'https://example.org/AbCd1234' }],
    ['no address', {}],
    ['an unknown site', { Site: '?' }],
  ])('is over the board for a PGN with %s', (_, headers) => {
    expect(playedOf('pgn', headers)).toBe('otb');
  });
});

describe('otherPlayed', () => {
  it('switches online and over the board', () => {
    expect(otherPlayed('online')).toBe('otb');
    expect(otherPlayed('otb')).toBe('online');
  });
});
