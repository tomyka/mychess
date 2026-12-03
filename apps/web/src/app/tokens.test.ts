// @vitest-environment node
// Every text, control and focus pair in docs/design/README.md's contrast
// table, read from tokens.css itself, in both themes (WCAG 2.2 AA).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MARK_COLOURS } from '../lib/brand';

const read = (): string =>
  readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

type Pair = readonly [light: string, dark: string];

/** `--color-<name>: light-dark(#xxxxxx, #yyyyyy)` or a single hex. */
function token(name: string): Pair {
  const CSS = read();
  const both = new RegExp(
    `--color-${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`,
    'i',
  ).exec(CSS);
  if (both?.[1] !== undefined && both[2] !== undefined)
    return [both[1], both[2]];
  const one = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(CSS);
  if (one?.[1] === undefined) throw new Error(`no token ${name}`);
  return [one[1], one[1]];
}

const channel = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
};

const ratio = (a: string, b: string): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** A colour's hue in degrees (HSL hue), 0 to 360. */
const hue = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (max === r) return (60 * (((g - b) / d) % 6) + 360) % 360;
  if (max === g) return 60 * ((b - r) / d + 2);
  return 60 * ((r - g) / d + 4);
};

const TEXT = 4.5;
const UI = 3;
/** Success must sit this many degrees of hue away from the accent (R-280). */
const MIN_HUE_GAP = 30;

const PAIRS: readonly (readonly [fg: string, bg: string, min: number])[] = [
  ['fg', 'bg', TEXT],
  ['fg', 'surface', TEXT],
  ['fg-muted', 'bg', TEXT],
  ['fg-muted', 'surface', TEXT],
  // A disabled primary button's label (#381 part 4): the button does not
  // fade, so a pending label ("Importing") stays readable.
  ['fg-muted', 'sunken', TEXT],
  ['accent', 'bg', TEXT],
  ['accent', 'surface', TEXT],
  ['accent', 'accent-subtle', TEXT],
  ['accent-fg', 'accent', TEXT],
  ['focus', 'bg', UI],
  ['focus', 'surface', UI],
  ['border-strong', 'bg', UI],
  ['border-strong', 'surface', UI],
  // The move badges' white glyph (owner choice D, #381): a graphic, 3:1.
  ['board-badge-glyph', 'board-badge-correct', UI],
  ['board-badge-glyph', 'board-badge-wrong', UI],
  // The board's coordinates (#381 part 4): small bold text on the square
  // they sit in, at 3:1; brown on a light square, white on a dark one.
  ['board-coord-on-light', 'board-light', UI],
  ['board-coord-on-dark', 'board-dark', UI],
  ...(['success', 'error', 'due', 'learned'] as const).flatMap(
    (s) =>
      [
        [s, 'bg', TEXT],
        [s, 'surface', TEXT],
        [s, `${s}-subtle`, TEXT],
        ['on-state', s, TEXT],
      ] as const,
  ),
  // Game analysis labels (R-286): text on the page and on cards.
  ...(['inaccuracy', 'mistake', 'blunder'] as const).flatMap(
    (s) =>
      [
        [s, 'bg', TEXT],
        [s, 'surface', TEXT],
      ] as const,
  ),
  // The evaluation graph (#470): the two areas apart, the midline and the
  // ply marker visible on both (graphics, 3:1).
  ['eval-white', 'eval-black', UI],
  ['border-strong', 'eval-white', UI],
  ['border-strong', 'eval-black', UI],
  ['eval-marker', 'eval-white', UI],
  ['eval-marker', 'eval-black', UI],
];

describe('tokens.css contrast (WCAG 2.2 AA)', () => {
  it.each(PAIRS)('%s on %s reaches %d:1 in both themes', (fg, bg, min) => {
    const [fgLight, fgDark] = token(fg);
    const [bgLight, bgDark] = token(bg);
    expect(ratio(fgLight, bgLight)).toBeGreaterThanOrEqual(min);
    expect(ratio(fgDark, bgDark)).toBeGreaterThanOrEqual(min);
  });

  it('measures black on white as 21:1 and a colour on itself as 1:1', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(ratio('#006a44', '#006a44')).toBe(1);
  });
});

describe('the logo mark (R-280)', () => {
  it('keeps the white M readable on the green tile', () => {
    expect(ratio(MARK_COLOURS.glyph, MARK_COLOURS.tile)).toBeGreaterThanOrEqual(
      TEXT,
    );
  });

  it('keeps the yellow centre node visible on the green tile (graphic, 3:1)', () => {
    expect(ratio(MARK_COLOURS.node, MARK_COLOURS.tile)).toBeGreaterThanOrEqual(
      UI,
    );
  });

  it('uses the same green as the interface accent in the light theme', () => {
    expect(token('accent')[0]).toBe(MARK_COLOURS.tile);
  });

  it('keeps success a different hue from the accent', () => {
    // Success and accent were both greens; success is now a yellow-green so
    // a saved change is never mistaken for a link or a primary button.
    const [accentLight, accentDark] = token('accent');
    const [successLight, successDark] = token('success');
    expect(Math.abs(hue(accentLight) - hue(successLight))).toBeGreaterThan(
      MIN_HUE_GAP,
    );
    expect(Math.abs(hue(accentDark) - hue(successDark))).toBeGreaterThan(
      MIN_HUE_GAP,
    );
  });
});
