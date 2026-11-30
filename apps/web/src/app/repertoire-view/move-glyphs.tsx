import type { SanParts } from '@mychess/chess';
import type { JSX } from 'react';
import { MARK_LOOK, type MoveMark } from './move-marks';

/**
 * A move's SAN with its move assessment, then its position assessment in
 * its own span, muted unless on the accent (R-267). The text stays "e4 ⩲":
 * the position part brings its space.
 */
export function MoveSan({
  parts,
  muted,
}: {
  readonly parts: SanParts;
  readonly muted: boolean;
}): JSX.Element {
  return (
    <>
      {parts.move}
      {parts.position === '' ? null : (
        <span data-position-glyph="" className={muted ? 'text-fg-muted' : ''}>
          {parts.position}
        </span>
      )}
    </>
  );
}

/** The small marks after a SAN, in order; their meaning is in the chip's name. */
export function MoveGlyphs({
  marks,
}: {
  readonly marks: readonly MoveMark[];
}): JSX.Element | null {
  if (marks.length === 0) return null;
  return (
    <span aria-hidden="true" className="flex gap-0.5 text-xs">
      {marks.map((mark) => (
        <svg
          key={mark}
          viewBox="0 0 16 16"
          className="size-3"
          fill="currentColor"
          {...MARK_LOOK[mark].attribute}
        >
          <path d={MARK_LOOK[mark].glyph} />
        </svg>
      ))}
    </span>
  );
}
