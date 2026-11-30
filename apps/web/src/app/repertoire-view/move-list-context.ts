import {
  moveKey,
  type RepertoireGraph,
  type RepertoireMove,
} from '@mychess/chess';
import type { NoteKind } from './move-glyphs';

/** A path's identity: its moves' keys. */
export const pathId = (path: readonly RepertoireMove[]): string =>
  path.map((m) => moveKey(m.from, m.san)).join(' ');

/** What the move list's parts share. */
export interface ListContext {
  readonly graph: RepertoireGraph;
  readonly whiteFirst: boolean;
  /** The moves to the current move. */
  readonly path: readonly RepertoireMove[];
  readonly notedMoves: Readonly<Record<string, string>>;
  readonly noteKind: NoteKind;
  readonly keptNoteMoves: ReadonlySet<string>;
  readonly onGoto: (path: readonly RepertoireMove[]) => void;
  /**
   * The nested runs (R-255) and shortened first-level blocks (R-261) the
   * viewer opened, by their open key ("run:..." or "block:...").
   */
  readonly openRuns: ReadonlySet<string>;
  readonly onToggleRun: (key: string) => void;
  /** Inside a variation block: written smaller and muted (R-260). */
  readonly inVariationBlock: boolean;
}
