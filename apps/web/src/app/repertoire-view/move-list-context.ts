import type {
  Numbering,
  RepertoireGraph,
  RepertoireMove,
} from '@mychess/chess';
import type { NoteKind } from './move-glyphs';

/** What the move list's parts share. */
export interface ListContext {
  readonly graph: RepertoireGraph;
  /** How the chapter's moves are numbered and written, from its root. */
  readonly numbering: Numbering;
  /** The moves to the current move. */
  readonly path: readonly RepertoireMove[];
  readonly notedMoves: Readonly<Record<string, string>>;
  readonly noteKind: NoteKind;
  readonly keptNoteMoves: ReadonlySet<string>;
  readonly onGoto: (path: readonly RepertoireMove[]) => void;
  /**
   * Opens or folds what a fold control, "... N more" or a "+N" badge
   * names: its item's open key (move-layout.ts).
   */
  readonly onToggleOpen: (openKey: string) => void;
  /** Inside a variation block: written smaller and muted (R-260). */
  readonly inVariationBlock: boolean;
}
