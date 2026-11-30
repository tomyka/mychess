import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './board-thumbnail.css';
import { boardPieces, type PlacedPiece, type Side } from '@mychess/chess';
import { createElement, type JSX } from 'react';

const percent = (squares: number): string => `${String(squares * 12.5)}%`;

/** Where a piece sits, from the top left, with `orientation` at the bottom. */
function placeOf(
  piece: PlacedPiece,
  orientation: Side,
): { left: string; top: string } {
  const white = orientation === 'white';
  return {
    left: percent(white ? piece.file : 7 - piece.file),
    top: percent(white ? 7 - piece.rank : piece.rank),
  };
}

/**
 * A small static board of `positionKey` (R-241), oriented to `orientation`.
 * Decorative: the card that holds it says what it shows in words. The
 * pieces are chessground's cburnett images, which its stylesheet draws on a
 * `piece` element inside `.cg-wrap` (as the promotion picker does).
 */
export function BoardThumbnail({
  positionKey,
  orientation,
  className = '',
}: {
  readonly positionKey: string;
  readonly orientation: Side;
  readonly className?: string;
}): JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={`cg-wrap board-thumb rounded-board ${className}`}
    >
      {boardPieces(positionKey).map((piece) =>
        createElement('piece', {
          key: `${String(piece.file)}${String(piece.rank)}`,
          className: `${piece.color} ${piece.role}`,
          style: placeOf(piece, orientation),
        }),
      )}
    </span>
  );
}
