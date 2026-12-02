import { gamePositions } from '@mychess/chess';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { GameMoves, type MoveMark } from './game-moves';

// 1. f3 e5 2. g4 Qh4#: White's last move gives the mate in 1 to Black.
const POSITIONS = gamePositions(['f3', 'e5', 'g4', 'Qh4#']);
const MARKS: readonly (MoveMark | undefined)[] = [
  undefined,
  { score: { kind: 'cp', cp: 20 }, label: null },
  { score: { kind: 'mate', moves: 3 }, label: 'mistake' },
  { score: { kind: 'mate', moves: -1 }, label: 'blunder' },
  { score: { kind: 'won', winner: 'black' }, label: null },
];

function list(marks: readonly (MoveMark | undefined)[] = []): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameMoves positions={POSITIONS} ply={0} marks={marks} onGoto={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

describe('GameMoves marks (R-286)', () => {
  it('names each move with its label and its evaluation in words', () => {
    list(MARKS);
    expect(screen.getByRole('button', { name: '1. f3, +0.2' })).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'e5, Mistake, White mates in 3' }),
    ).toBeDefined();
    expect(
      screen.getByRole('button', { name: '2. g4, Blunder, Black mates in 1' }),
    ).toBeDefined();
  });

  it('shows no evaluation on the mating move', () => {
    list(MARKS);
    const mate = screen.getByRole('button', { name: 'Qh4#' });
    expect(mate.textContent).toBe('Qh4#');
  });

  it('shows the glyph and the evaluation beside the move', () => {
    list(MARKS);
    expect(
      screen.getByRole('button', { name: '2. g4, Blunder, Black mates in 1' })
        .textContent,
    ).toBe('2. g4??#-1');
  });

  it('keeps a label on the mating move, without an evaluation', () => {
    list([
      ...MARKS.slice(0, 4),
      { score: { kind: 'won', winner: 'black' }, label: 'inaccuracy' },
    ]);
    expect(
      screen.getByRole('button', { name: 'Qh4#, Inaccuracy' }),
    ).toBeDefined();
  });

  it('names a move with no analysis by its move alone', () => {
    list();
    for (const name of ['1. f3', 'e5', '2. g4', 'Qh4#'])
      expect(screen.getByRole('button', { name })).toBeDefined();
  });
});
