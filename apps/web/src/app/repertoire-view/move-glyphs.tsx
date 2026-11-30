import type { SanParts } from '@mychess/chess';
import type { JSX } from 'react';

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

/** Whose notes the list marks: see `MoveListProps.noteKind`. */
export type NoteKind = 'personal' | 'coach';

/** A mark after a SAN: the viewer's own note, or a fork's kept coach note. */
export type NoteMark = NoteKind | 'kept';

/** What a chip marks after its SAN; the chip's name says each in words. */
export interface ChipGlyphs {
  readonly comment: boolean;
  readonly marks: readonly NoteMark[];
  readonly transposes: boolean;
}

/** The pen: a coach's note (also the coach's note strip). */
export const PEN_GLYPH = 'M11 1.5l3.5 3.5-8.5 8.5H2.5V10zM2 15h12v-1H2z';

/**
 * The note marks: a lock for a private Personal note, a pen for a coach's
 * note, the viewing coach's own or one a fork kept.
 */
const NOTE_GLYPH: Readonly<Record<NoteMark, string>> = {
  personal: 'M5 7V5a3 3 0 0 1 6 0v2h1v7H4V7zm2 0h2V5a1 1 0 0 0-2 0z',
  coach: PEN_GLYPH,
  kept: PEN_GLYPH,
};

/** The small comment and note marks after a SAN; their meaning is in the chip's name. */
export function MoveGlyphs({
  glyphs,
}: {
  readonly glyphs: ChipGlyphs;
}): JSX.Element | null {
  const { comment, marks, transposes } = glyphs;
  if (!comment && marks.length === 0 && !transposes) return null;
  return (
    <span aria-hidden="true" className="flex gap-0.5 text-xs">
      {transposes ? (
        // Two opposite arrows: the line goes on where it was shown already.
        <svg
          viewBox="0 0 16 16"
          className="size-3"
          fill="currentColor"
          data-transposition=""
        >
          <path d="M2 5h9V2.5L15 6l-4 3.5V7H2zM14 11H5V8.5L1 12l4 3.5V13h9z" />
        </svg>
      ) : null}
      {comment ? (
        <svg viewBox="0 0 16 16" className="size-3" fill="currentColor">
          <path d="M2 3h12v8H6l-3 3v-3H2z" />
        </svg>
      ) : null}
      {marks.map((mark) => (
        <svg
          key={mark}
          viewBox="0 0 16 16"
          className="size-3"
          fill="currentColor"
          data-note={mark}
        >
          <path d={NOTE_GLYPH[mark]} />
        </svg>
      ))}
    </span>
  );
}
