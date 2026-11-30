import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';

/** A training answer's badge (docs/design/training-screen.md, Move feedback). */
export type BadgeKind = 'correct' | 'wrong';

/*
 * Chessground draws a custom shape on the square as a 100-unit box from its
 * top left corner, in a layer over the pieces (z-index 9) and under a
 * dragged one (11). The disc, 38% of the square (owner choice D), is
 * centred just inside the top right corner (100, 0), as lichess draws its
 * move glyphs, so it sits beside the piece, not on it, and a neighbour's
 * piece does not hide it. board.css colours it by class: an SVG attribute
 * cannot read a token.
 */
const DISC = '<circle cx="94" cy="6" r="19"/>';

/*
 * The soft shadow (0 1px 3px at 0.45 on a 60px square) as an SVG filter: a
 * CSS filter on an SVG element is ignored by Safari.
 */
const SHADOW =
  '<defs><filter id="badge-shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1.7" stdDeviation="2.5" flood-opacity="0.45"/></filter></defs>';

/*
 * Each glyph is scaled to a 27.4-unit box (72% of the disc) centred on it,
 * so from (80.3, -7.7): moving or resizing the disc moves these too. The
 * cross's stroke is set in board.css, in its own 24-unit units.
 */

/** The check is lichess's (chessground/src/glyph.ts), on a 100-unit box. */
const CHECK =
  '<path transform="translate(80.3 -7.7) scale(0.274)" d="M87 32.8q0 2-1.4 3.2L51 70.6 44.6 77q-1.7 1.3-3.4 1.3-1.8 0-3.1-1.3L14.3 53.3Q13 52 13 50q0-2 1.3-3.2l6.4-6.5Q22.4 39 24 39q1.9 0 3.2 1.3l14 14L72.7 23q1.3-1.3 3.2-1.3 1.6 0 3.3 1.3l6.4 6.5q1.3 1.4 1.3 3.4z"/>';

/** The cross, drawn heavier to match the check, on a 24-unit box. */
const CROSS =
  '<path transform="translate(80.3 -7.7) scale(1.1417)" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>';

const GLYPHS: Record<BadgeKind, string> = { correct: CHECK, wrong: CROSS };

/** The badge of a `kind` answer on `square`, as a chessground shape. */
export function badgeShape(square: Key, kind: BadgeKind): DrawShape {
  const disc = `<g filter="url(#badge-shadow)">${DISC}</g>`;
  return {
    orig: square,
    customSvg: {
      html: `${SHADOW}<g class="badge badge-${kind}">${disc}${GLYPHS[kind]}</g>`,
    },
  };
}
