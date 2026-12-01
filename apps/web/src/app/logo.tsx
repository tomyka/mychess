// The brand mark (R-280): an M drawn as a path of nodes (a repertoire is a
// graph of positions) on a solid green tile, with one yellow centre node.
// Decorative: the wordmark beside it carries the name. The colours are
// fixed in both themes (a green tile with a white M reads on either page).
import type { JSX } from 'react';
import { BRAND_PARTS, MARK_COLOURS } from '../lib/brand';

const PATH = '16,48 16,18 32,38 48,18 48,48';
const CORNERS = [
  [16, 48],
  [16, 18],
  [48, 18],
  [48, 48],
] as const;

/** The mark alone, on a 64 x 64 grid. */
export function LogoMark({
  className = 'size-7',
}: {
  /** Its size (a `size-*` class); it never shrinks in a row. */
  readonly className?: string;
}): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className={`${className} shrink-0`}
    >
      <rect width="64" height="64" rx="14" fill={MARK_COLOURS.tile} />
      <polyline
        points={PATH}
        fill="none"
        stroke={MARK_COLOURS.glyph}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {CORNERS.map(([cx, cy]) => (
        <circle
          key={`${String(cx)}-${String(cy)}`}
          cx={cx}
          cy={cy}
          r={4.5}
          fill={MARK_COLOURS.glyph}
        />
      ))}
      <circle cx={32} cy={38} r={5.5} fill={MARK_COLOURS.node} />
    </svg>
  );
}

/** The mark and the wordmark: "My" in the accent, "Chess" in the text colour. */
export function Logo(): JSX.Element {
  const [lead, rest] = BRAND_PARTS;
  return (
    <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-fg">
      <LogoMark />
      <span>
        <span className="text-accent">{lead}</span>
        {rest}
      </span>
    </span>
  );
}
