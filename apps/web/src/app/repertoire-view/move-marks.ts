import { moveKey } from '@mychess/chess';
import type { MoveToken } from './move-rows';

/** Whose notes the list marks: see `MoveListProps.noteKind`. */
export type NoteKind = 'personal' | 'coach';

/**
 * What a chip marks after its SAN: a comment, the viewer's own note, a
 * fork's kept coach note, a transposition.
 */
export type MoveMark = 'comment' | NoteKind | 'kept' | 'transposes';

/** The pen: a coach's note (also the coach's note strip). */
export const PEN_GLYPH = 'M11 1.5l3.5 3.5-8.5 8.5H2.5V10zM2 15h12v-1H2z';

/** How a mark is drawn and said. */
interface MarkLook {
  /** Its 16x16 glyph's path. */
  readonly glyph: string;
  /** What it means in the chip's name: a `repertoires.moves` message key. */
  readonly word:
    | 'hasComment'
    | 'hasNote'
    | 'hasCoachNote'
    | 'hasKeptCoachNote'
    | 'transposes';
  /** The attribute the glyph carries, naming the mark. */
  readonly attribute: Readonly<Record<string, string>>;
}

/**
 * Each mark's glyph and word: a speech bubble for a comment, a lock for a
 * private Personal note, a pen for a coach's note (the viewing coach's own
 * or one a fork kept), two opposite arrows for a transposition (the line
 * goes on where it was shown already).
 */
export const MARK_LOOK: Readonly<Record<MoveMark, MarkLook>> = {
  comment: {
    glyph: 'M2 3h12v8H6l-3 3v-3H2z',
    word: 'hasComment',
    attribute: {},
  },
  personal: {
    glyph: 'M5 7V5a3 3 0 0 1 6 0v2h1v7H4V7zm2 0h2V5a1 1 0 0 0-2 0z',
    word: 'hasNote',
    attribute: { 'data-note': 'personal' },
  },
  coach: {
    glyph: PEN_GLYPH,
    word: 'hasCoachNote',
    attribute: { 'data-note': 'coach' },
  },
  kept: {
    glyph: PEN_GLYPH,
    word: 'hasKeptCoachNote',
    attribute: { 'data-note': 'kept' },
  },
  transposes: {
    glyph: 'M2 5h9V2.5L15 6l-4 3.5V7H2zM14 11H5V8.5L1 12l4 3.5V13h9z',
    word: 'transposes',
    attribute: { 'data-transposition': '' },
  },
};

/** The note inputs the list marks moves by: see `MoveListProps`. */
export interface NoteInputs {
  readonly notedMoves: Readonly<Record<string, string>>;
  readonly noteKind: NoteKind;
  readonly keptNoteMoves: ReadonlySet<string>;
}

/** A list move's marks, in the order the chip draws and says them. */
export type MarksOf = (token: MoveToken) => readonly MoveMark[];

/**
 * The marks of a list move, from the notes: its comment, the viewer's own
 * note, a kept coach note, then whether it transposes.
 */
export function marksFrom(notes: NoteInputs): MarksOf {
  return ({ move, transposes }) => {
    const key = moveKey(move.from, move.san);
    return [
      ...(move.comment === null ? [] : (['comment'] as const)),
      ...(notes.notedMoves[key] === undefined ? [] : [notes.noteKind]),
      ...(notes.keptNoteMoves.has(key) ? (['kept'] as const) : []),
      ...(transposes ? (['transposes'] as const) : []),
    ];
  };
}
