// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { badgeShape } from './badges';

describe('a training answer’s badge', () => {
  it('is a custom shape on its square, classed by kind for board.css', () => {
    const right = badgeShape('e4', 'correct');
    expect(right.orig).toBe('e4');
    expect(right.dest).toBeUndefined();
    expect(right.brush).toBeUndefined();
    expect(right.customSvg?.html).toContain('<g class="badge badge-correct">');
    expect(badgeShape('a3', 'wrong').customSvg?.html).toContain(
      '<g class="badge badge-wrong">',
    );
  });

  it('shadows its disc with an SVG filter, which Safari draws', () => {
    const html = badgeShape('e4', 'correct').customSvg?.html ?? '';
    expect(html).toContain('<filter id="badge-shadow"');
    expect(html).toContain('<g filter="url(#badge-shadow)"><circle');
  });

  it('centres its disc just inside the square’s top right corner, off the piece', () => {
    // Chessground's 100-unit box starts at the square's top left corner; its
    // top right corner is (100, 0).
    expect(badgeShape('e4', 'correct').customSvg?.html).toContain(
      '<circle cx="94" cy="6" r="19"/>',
    );
  });

  it('draws a check for a right move and a cross for a wrong one', () => {
    const check = badgeShape('e4', 'correct').customSvg?.html ?? '';
    const cross = badgeShape('e4', 'wrong').customSvg?.html ?? '';
    expect(check).toContain('d="M87 32.8');
    expect(cross).toContain('d="M6.5 6.5l11 11M17.5 6.5l-11 11"');
  });
});
