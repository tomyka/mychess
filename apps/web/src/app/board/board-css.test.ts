// @vitest-environment node
// The board's coordinates as board.css draws them (#381 part 4): each
// square's own coordinate colour, measured at 3:1 in tokens.test.ts, and a
// larger size from lg up, where the board is larger.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(new URL('./board.css', import.meta.url), 'utf8');

/** The declarations of the first rule whose selector is `selector`. */
function rule(selector: string, css: string = CSS): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  return css.slice(at, css.indexOf('}', at));
}

describe('board.css coordinates', () => {
  it('colours a light square’s coordinate and a dark one’s with their tokens', () => {
    expect(rule('.cg-wrap coords coord.coord-light')).toContain(
      'color: var(--color-board-coord-on-light);',
    );
    expect(rule('.cg-wrap coords coord.coord-dark')).toContain(
      'color: var(--color-board-coord-on-dark);',
    );
  });

  it('writes the file letters in lower case, as chess notation does: chessground’s "B" reads as a bishop (sign-off)', () => {
    expect(rule('.cg-wrap coords.files')).toContain('text-transform: none;');
  });

  it('writes them at 0.875rem, and 1rem from lg up: one step larger than before, on every board (R-267)', () => {
    expect(rule('.cg-wrap coords')).toContain('font-size: 0.875rem;');
    const lg = CSS.slice(CSS.indexOf('@media (width >= 64rem) {'));
    expect(rule('.cg-wrap coords', lg)).toContain('font-size: 1rem;');
  });
});

describe('board.css move badges', () => {
  it('colours each badge’s disc and glyph with its tokens', () => {
    expect(rule('.cg-wrap .badge-correct circle')).toContain(
      'fill: var(--color-board-badge-correct);',
    );
    expect(rule('.cg-wrap .badge-wrong circle')).toContain(
      'fill: var(--color-board-badge-wrong);',
    );
    expect(rule('.cg-wrap .badge-correct path')).toContain(
      'fill: var(--color-board-badge-glyph);',
    );
    expect(rule('.cg-wrap .badge-wrong path')).toContain(
      'stroke: var(--color-board-badge-glyph);',
    );
  });

  it('clips what reaches past the board’s right edge, so the page does not widen', () => {
    expect(rule('.cg-wrap')).toContain('overflow-x: clip;');
  });
});
