import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  GAME_SPEEDS,
  gameSpeed,
  speedsAmong,
  timeControlOf,
  type GameSpeed,
} from './game-speed';

describe('gameSpeed (R-312, Lichess: base + 40 x increment)', () => {
  it.each([
    ['15+0', 'bullet'],
    ['60+0', 'bullet'],
    ['120+1', 'bullet'],
    ['179', 'bullet'],
    ['180', 'blitz'],
    ['180+2', 'blitz'],
    ['300+3', 'blitz'],
    ['479', 'blitz'],
    ['480', 'rapid'],
    ['600+5', 'rapid'],
    ['900+10', 'rapid'],
    ['1499', 'rapid'],
    ['1500', 'classical'],
    ['1800+0', 'classical'],
    ['1800+30', 'classical'],
  ] as const)('reads %s as %s', (tag, speed) => {
    expect(gameSpeed(tag, 'online')).toBe(speed);
    expect(gameSpeed(tag, 'otb')).toBe(speed);
  });

  it('counts forty moves of increment', () => {
    // 60 + 40 x 3 = 180: blitz, not bullet.
    expect(gameSpeed('60+3', 'online')).toBe('blitz');
    // 139 + 40 = 179 and 140 + 40 = 180: the bound is exclusive.
    expect(gameSpeed('139+1', 'online')).toBe('bullet');
    expect(gameSpeed('140+1', 'online')).toBe('blitz');
  });

  it('reads a correspondence control', () => {
    expect(gameSpeed('-', 'online')).toBe('correspondence');
    expect(gameSpeed('1/259200', 'online')).toBe('correspondence');
    expect(gameSpeed('1/86400', 'otb')).toBe('correspondence');
  });

  it("uses a multi-period control's first period", () => {
    expect(gameSpeed('40/7200:1800', 'otb')).toBe('classical');
    expect(gameSpeed('40/5400+30:1800+30', 'otb')).toBe('classical');
    expect(gameSpeed('40/600:60', 'otb')).toBe('rapid');
    expect(gameSpeed('40/120+1:60', 'otb')).toBe('bullet');
  });

  it('trims the tag', () => {
    expect(gameSpeed('  300+2 ', 'online')).toBe('blitz');
  });

  it('is classical over the board and unknown online without a usable tag', () => {
    for (const tag of [null, '', ' ', '?', 'abc', '5+', '+5', '*60', '3|2']) {
      expect(gameSpeed(tag, 'otb')).toBe('classical');
      expect(gameSpeed(tag, 'online')).toBe('unknown');
    }
  });

  const RANK: Readonly<Record<GameSpeed, number>> = {
    bullet: 0,
    blitz: 1,
    rapid: 2,
    classical: 3,
    correspondence: 4,
    unknown: 5,
  };

  it('never gets faster as the base time grows', () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 100_000 }),
        fc.nat({ max: 1_000 }),
        fc.nat({ max: 1_000 }),
        fc.constantFrom('online' as const, 'otb' as const),
        (base, more, increment, played) => {
          const at = (b: number): number =>
            RANK[gameSpeed(`${String(b)}+${String(increment)}`, played)];
          expect(at(base)).toBeLessThanOrEqual(at(base + more));
          expect(at(base)).toBeLessThanOrEqual(RANK.classical);
        },
      ),
    );
  });

  it('never throws and always names a speed', () => {
    fc.assert(
      fc.property(
        fc.option(fc.string()),
        fc.constantFrom('online' as const, 'otb' as const),
        (tag, played) => {
          expect(GAME_SPEEDS).toContain(gameSpeed(tag, played));
        },
      ),
    );
  });
});

describe('timeControlOf', () => {
  it('reads the TimeControl tag, trimmed', () => {
    expect(timeControlOf({ TimeControl: ' 600+5 ' })).toBe('600+5');
    expect(timeControlOf({ TimeControl: '40/7200:1800' })).toBe('40/7200:1800');
    expect(timeControlOf({ TimeControl: '-' })).toBe('-');
    expect(timeControlOf({ TimeControl: '?' })).toBe('?');
  });

  it('is null without a tag, for a blank one, or one that is no time control', () => {
    expect(timeControlOf({ Event: 'Club' })).toBeNull();
    expect(timeControlOf({ TimeControl: '  ' })).toBeNull();
    expect(timeControlOf({ TimeControl: '3 min' })).toBeNull();
    expect(timeControlOf({ TimeControl: '1'.repeat(65) })).toBeNull();
    expect(timeControlOf({ TimeControl: '1'.repeat(64) })).toBe('1'.repeat(64));
  });
});

describe('speedsAmong (R-313: the speed filter offers the speeds present)', () => {
  it('lists each speed once, fastest first, unknown last', () => {
    expect(
      speedsAmong(['unknown', 'classical', 'blitz', 'classical', 'bullet']),
    ).toEqual(['bullet', 'blitz', 'classical', 'unknown']);
  });

  it('is empty for no games', () => {
    expect(speedsAmong([])).toEqual([]);
  });

  it('keeps every speed in GAME_SPEEDS order', () => {
    expect(speedsAmong([...GAME_SPEEDS].reverse())).toEqual([...GAME_SPEEDS]);
  });
});
