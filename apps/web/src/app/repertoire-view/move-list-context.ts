import type {
  Numbering,
  RepertoireGraph,
  RepertoireMove,
} from '@mychess/chess';
import type { MarksOf } from './move-marks';

/** What the move list's parts share. */
export interface ListContext {
  readonly graph: RepertoireGraph;
  /** How the variation's moves are numbered and written, from its root. */
  readonly numbering: Numbering;
  /** The moves to the current move. */
  readonly path: readonly RepertoireMove[];
  /** A move's marks, in the order its chip draws and names them. */
  readonly marksOf: MarksOf;
  readonly onGoto: (path: readonly RepertoireMove[]) => void;
  /**
   * Opens or folds what a fold control, "... N more" or a "+N" badge
   * names: its item's open key (move-layout.ts).
   */
  readonly onToggleOpen: (openKey: string) => void;
  /** Inside a sideline block: written smaller and muted (R-260). */
  readonly inSidelineBlock: boolean;
}
