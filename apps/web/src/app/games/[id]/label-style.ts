import type { MoveLabel } from '@mychess/chess';

/** How a move label looks: its annotation glyph and its colour class. */
interface LabelStyle {
  readonly glyph: string;
  readonly colour: string;
}

/** One look per label, shared by the move list and the summary counts. */
export const LABEL_STYLE: Readonly<Record<MoveLabel, LabelStyle>> = {
  inaccuracy: { glyph: '?!', colour: 'text-inaccuracy' },
  mistake: { glyph: '?', colour: 'text-mistake' },
  blunder: { glyph: '??', colour: 'text-blunder' },
};
