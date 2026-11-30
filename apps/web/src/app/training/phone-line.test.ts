import {
  lineText,
  numbering,
  positionKey,
  START_NUMBERING,
} from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { PHONE_MOVES, phoneLine } from './phone-line';

/** Moves without NAGs, by their SAN. */
const moves = (...sans: string[]) => sans.map((san) => ({ san, nags: [] }));

const MOVES = moves(
  ...'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'.split(' '),
);
/** A root with Black to move: after 1. e4. */
const FROM_BLACK = numbering(
  positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
);

describe('phoneLine', () => {
  it('writes a short line whole', () => {
    expect(phoneLine(MOVES.slice(0, 4), START_NUMBERING)).toBe(
      '1. e4 c6 2. d4 d5',
    );
  });

  it('writes a line of exactly six full moves whole, as lineText does', () => {
    const six = MOVES.slice(0, 2 * PHONE_MOVES);
    expect(phoneLine(six, START_NUMBERING)).toBe(
      lineText(six, START_NUMBERING),
    );
  });

  it('keeps the last six full moves, from a move number, after an ellipsis', () => {
    expect(phoneLine(MOVES, START_NUMBERING)).toBe(
      '… 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7',
    );
  });

  it('cuts before a White move when the line ends on one', () => {
    expect(phoneLine(MOVES.slice(0, 13), START_NUMBERING)).toBe(
      '… 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3',
    );
  });

  it('writes the moves with their signs (R-268)', () => {
    expect(
      phoneLine(
        [
          { san: 'e4', nags: [1] },
          { san: 'c6', nags: [14] },
        ],
        START_NUMBERING,
      ),
    ).toBe('1. e4! c6 ⩲');
  });

  it('starts a Black-first line with its number and dots', () => {
    expect(phoneLine(moves('c6', 'd4'), FROM_BLACK)).toBe('1... c6 2. d4');
  });

  it('cuts a long Black-first line at a White move number too', () => {
    expect(phoneLine(MOVES.slice(1), FROM_BLACK)).toBe(
      '… 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7',
    );
  });

  it('keeps as many full moves as asked', () => {
    expect(phoneLine(MOVES, START_NUMBERING, 2)).toBe('… 6. h4 h6 7. Nf3 Nd7');
  });

  it('is empty for no moves', () => {
    expect(phoneLine([], START_NUMBERING)).toBe('');
    expect(phoneLine([], FROM_BLACK)).toBe('');
  });
});
