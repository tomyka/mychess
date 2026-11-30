import { START_KEY, positionKey } from '@mychess/chess';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardThumbnail } from './board-thumbnail';

const pieces = (root: HTMLElement): Element[] => [
  ...root.querySelectorAll('piece'),
];

/** The one element `selector` finds in `root`; a miss fails the test. */
function only(root: HTMLElement, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
}

describe('BoardThumbnail', () => {
  it('draws every piece of the position, hidden from assistive technology', () => {
    const { container } = render(
      <BoardThumbnail positionKey={START_KEY} orientation="white" />,
    );
    const board = container.firstElementChild;
    expect(board?.getAttribute('aria-hidden')).toBe('true');
    expect(board?.classList.contains('cg-wrap')).toBe(true);
    expect(pieces(container)).toHaveLength(32);
  });

  it('names each piece by colour and role, as the cburnett set reads it', () => {
    const { container } = render(
      <BoardThumbnail positionKey={START_KEY} orientation="white" />,
    );
    expect(container.querySelectorAll('piece.white.pawn')).toHaveLength(8);
    expect(container.querySelectorAll('piece.black.knight')).toHaveLength(2);
    expect(container.querySelectorAll('piece.black.queen')).toHaveLength(1);
  });

  it('puts White at the bottom for White', () => {
    const { container } = render(
      <BoardThumbnail positionKey={START_KEY} orientation="white" />,
    );
    const king = only(container, 'piece.white.king');
    expect(king.style.left).toBe('50%');
    expect(king.style.top).toBe('87.5%');
  });

  it('turns the board for Black', () => {
    const { container } = render(
      <BoardThumbnail positionKey={START_KEY} orientation="black" />,
    );
    const king = only(container, 'piece.white.king');
    expect(king.style.left).toBe('37.5%');
    expect(king.style.top).toBe('0%');
  });

  it('draws a position after 1.e4', () => {
    const key = positionKey(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    );
    const { container } = render(
      <BoardThumbnail positionKey={key} orientation="white" />,
    );
    const pawns = [
      ...container.querySelectorAll<HTMLElement>('piece.white.pawn'),
    ];
    expect(
      pawns.some((p) => p.style.left === '50%' && p.style.top === '50%'),
    ).toBe(true);
    expect(
      pawns.some((p) => p.style.left === '50%' && p.style.top === '75%'),
    ).toBe(false);
  });

  it('adds the caller’s classes to the board', () => {
    const { container } = render(
      <BoardThumbnail
        positionKey={START_KEY}
        orientation="white"
        className="size-18"
      />,
    );
    expect(container.firstElementChild?.classList.contains('size-18')).toBe(
      true,
    );
  });
});
