import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { coverFingerprint } from './cover-fingerprint';
import type { Cover } from './game-trace';

const cover = (
  entries: readonly (readonly [string, readonly string[]])[],
): Cover => new Map(entries.map(([key, sans]) => [key, new Set(sans)]));

const A = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';

describe('coverFingerprint', () => {
  it('is 16 lowercase hex digits', () => {
    expect(coverFingerprint(cover([[A, ['e4']]]))).toMatch(/^[0-9a-f]{16}$/);
  });

  it('gives the empty cover the FNV-1a 64-bit offset basis', () => {
    expect(coverFingerprint(new Map())).toBe('cbf29ce484222325');
  });

  it('does not depend on the order positions and moves were added', () => {
    const one = cover([
      [A, ['e4', 'd4']],
      [B, ['e5', 'c5']],
    ]);
    const other = cover([
      [B, ['c5', 'e5']],
      [A, ['d4', 'e4']],
    ]);
    expect(coverFingerprint(one)).toBe(coverFingerprint(other));
  });

  it('changes when a move is added', () => {
    expect(coverFingerprint(cover([[A, ['e4']]]))).not.toBe(
      coverFingerprint(cover([[A, ['e4', 'd4']]])),
    );
  });

  it('changes when a move moves to another position', () => {
    expect(
      coverFingerprint(
        cover([
          [A, ['e4', 'd4']],
          [B, ['e5']],
        ]),
      ),
    ).not.toBe(
      coverFingerprint(
        cover([
          [A, ['e4']],
          [B, ['e5', 'd4']],
        ]),
      ),
    );
  });

  it('tells a position with no moves from no position', () => {
    expect(coverFingerprint(cover([[A, []]]))).not.toBe(
      coverFingerprint(new Map()),
    );
  });

  it('is the same for any insertion order (property)', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(fc.string(), fc.uniqueArray(fc.string())), {
          selector: ([key]) => key,
        }),
        (entries) => {
          const reversed = [...entries]
            .reverse()
            .map(([key, sans]) => [key, [...sans].reverse()] as const);
          expect(coverFingerprint(cover(entries))).toBe(
            coverFingerprint(cover(reversed)),
          );
        },
      ),
    );
  });
});
