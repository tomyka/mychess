import { gamePositions } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { BoardProps } from '../../board/board';
import { GameViewer } from './game-viewer';

vi.mock('../../board/board', () => ({
  Board: ({ view, label }: BoardProps) => (
    <div
      data-testid="board"
      aria-label={label}
      data-fen={view.fen}
      data-orientation={view.orientation}
      data-turn={view.turnColor}
      data-last={view.lastMove.join(',')}
      data-check={String(view.check)}
      data-dests={String(view.dests.size)}
    />
  ),
}));

const g = MESSAGES.games.game;
const POSITIONS = gamePositions(['e4', 'e5', 'Nf3']);
const FEN = POSITIONS.map((p) => p.fen);

function open(
  orientation: 'white' | 'black' = 'white',
  moves: readonly string[] = ['e4', 'e5', 'Nf3'],
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameViewer positions={gamePositions(moves)} orientation={orientation} />
    </NextIntlClientProvider>,
  );
}

const fen = (): string | null =>
  screen.getByTestId('board').getAttribute('data-fen');
const button = (name: string): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>('button', { name });
const press = (key: string, init: KeyboardEventInit = {}): void => {
  fireEvent.keyDown(window, { key, ...init });
};

describe('GameViewer (#434)', () => {
  it('opens on the start position, named for assistive technology', () => {
    open();
    expect(fen()).toBe(FEN[0]);
    expect(screen.getByLabelText(g.boardLabel)).toBeDefined();
    expect(screen.getByText(g.startPosition)).toBeDefined();
  });

  it('lists the moves, White numbered', () => {
    open();
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4', 'e5', '2. Nf3']);
  });

  it('shows the board to the player: their side below, nothing to move', () => {
    open('black');
    const board = screen.getByTestId('board');
    expect(board.getAttribute('data-orientation')).toBe('black');
    expect(board.getAttribute('data-dests')).toBe('0');
    expect(fen()).toBe(FEN[0]);
  });

  it('gives the side to move, the last move and check of the position', () => {
    open('white', ['e4', 'e5', 'Bc4', 'Qh4', 'Bxf7+']);
    const board = screen.getByTestId('board');
    expect(board.getAttribute('data-turn')).toBe('white');
    fireEvent.click(button('1. e4'));
    expect(board.getAttribute('data-turn')).toBe('black');
    expect(board.getAttribute('data-last')).toBe('e2,e4');
    expect(board.getAttribute('data-check')).toBe('false');
    fireEvent.click(button('End'));
    expect(board.getAttribute('data-check')).toBe('true');
    expect(board.getAttribute('data-last')).toBe('c4,f7');
  });

  it('steps with Next, Previous, Start and End, disabled at the ends', () => {
    open();
    expect(button(g.start).disabled).toBe(true);
    expect(button(g.previous).disabled).toBe(true);
    fireEvent.click(button(g.next));
    expect(fen()).toBe(FEN[1]);
    expect(button(g.start).disabled).toBe(false);
    fireEvent.click(button(g.end));
    expect(fen()).toBe(FEN[3]);
    expect(button(g.next).disabled).toBe(true);
    expect(button(g.end).disabled).toBe(true);
    fireEvent.click(button(g.previous));
    expect(fen()).toBe(FEN[2]);
    fireEvent.click(button(g.start));
    expect(fen()).toBe(FEN[0]);
  });

  it('steps with the arrow keys, Home and End', () => {
    open();
    press('ArrowRight');
    press('ArrowRight');
    expect(fen()).toBe(FEN[2]);
    press('ArrowLeft');
    expect(fen()).toBe(FEN[1]);
    press('End');
    expect(fen()).toBe(FEN[3]);
    press('ArrowRight');
    expect(fen()).toBe(FEN[3]);
    press('Home');
    expect(fen()).toBe(FEN[0]);
    press('ArrowLeft');
    expect(fen()).toBe(FEN[0]);
  });

  it('leaves keys alone that a field, a modifier or the board already took', () => {
    open();
    const field = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(field, { key: 'ArrowRight' });
    press('ArrowRight', { ctrlKey: true });
    press('ArrowRight', { altKey: true });
    press('ArrowRight', { metaKey: true });
    press('ArrowRight', { shiftKey: true });
    expect(fen()).toBe(FEN[0]);
    const taken = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      cancelable: true,
    });
    taken.preventDefault();
    window.dispatchEvent(taken);
    expect(fen()).toBe(FEN[0]);
    field.remove();
  });

  it('stops listening when it is gone', () => {
    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <GameViewer positions={POSITIONS} orientation="white" />
      </NextIntlClientProvider>,
    );
    unmount();
    expect(() => {
      press('ArrowRight');
    }).not.toThrow();
  });

  it('jumps to a move from the list and marks it current', () => {
    open();
    fireEvent.click(button('e5'));
    expect(fen()).toBe(FEN[2]);
    expect(button('e5').getAttribute('aria-current')).toBe('true');
    expect(button('1. e4').getAttribute('aria-current')).toBeNull();
    fireEvent.click(button('2. Nf3'));
    expect(fen()).toBe(FEN[3]);
    expect(button('2. Nf3').getAttribute('aria-current')).toBe('true');
    expect(button('e5').getAttribute('aria-current')).toBeNull();
  });

  it('marks no move at the start and says which move it is on', () => {
    open();
    expect(
      screen
        .getAllByRole('button')
        .filter((b) => b.getAttribute('aria-current') === 'true'),
    ).toHaveLength(0);
    press('ArrowRight');
    expect(screen.getByRole('status').textContent).toBe('1. e4');
    press('ArrowRight');
    expect(screen.getByRole('status').textContent).toBe('e5');
    press('Home');
    expect(screen.getByRole('status').textContent).toBe(g.startPosition);
  });

  it('copes with a game of no moves', () => {
    open('white', []);
    expect(fen()).toBe(FEN[0]);
    expect(button(g.next).disabled).toBe(true);
    expect(button(g.end).disabled).toBe(true);
    press('ArrowRight');
    expect(fen()).toBe(FEN[0]);
  });
});
