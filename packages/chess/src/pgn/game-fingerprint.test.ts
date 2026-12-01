import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gameFingerprint } from './game-fingerprint';

const game = (over: Partial<Parameters<typeof gameFingerprint>[0]> = {}) => ({
  headers: { White: 'Rokas', Black: 'Ana', Date: '2024.03.15' },
  moves: ['e4', 'e5'],
  ...over,
});

describe('gameFingerprint', () => {
  it('is the same for the same game whatever its comments or other tags', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (event, clock) => {
        expect(
          gameFingerprint(
            game({
              headers: {
                White: 'Rokas',
                Black: 'Ana',
                Date: '2024.03.15',
                Event: event,
                TimeControl: clock,
              },
            }),
          ),
        ).toBe(gameFingerprint(game()));
      }),
    );
  });

  it('ignores case and spaces in names', () => {
    expect(
      gameFingerprint(
        game({
          headers: { White: ' ROKAS', Black: 'ana ', Date: '2024.03.15' },
        }),
      ),
    ).toBe(gameFingerprint(game()));
  });

  it('differs by players, date and moves', () => {
    const base = gameFingerprint(game());
    expect(gameFingerprint(game({ moves: ['d4', 'd5'] }))).not.toBe(base);
    expect(
      gameFingerprint(
        game({ headers: { White: 'Ana', Black: 'Rokas', Date: '2024.03.15' } }),
      ),
    ).not.toBe(base);
    expect(
      gameFingerprint(
        game({ headers: { White: 'Rokas', Black: 'Ana', Date: '2024.03.16' } }),
      ),
    ).not.toBe(base);
  });
});
