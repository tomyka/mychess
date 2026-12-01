// What the builder's edits are, given the screen as it is: a new move, the
// current move removed, the comment field and the variation list's actions.
// Internal to the builder (use-repertoire-builder.tsx).
import { moveKey, pathMoveText, removalCount } from '@mychess/chess';
import { placeAdded } from './board-play';
import type { VariationBuilder } from './variation-list';
import type { CommentEditor } from './comment';
import type { Edit } from './builder-edit';
import { editsBlocked, type ScreenState } from './screen-state';

/** A new move played on the board or typed, saved where the screen is. */
export function addMove(
  state: ScreenState,
  edit: Edit,
  from: string,
): (san: string) => void {
  const { variationId, path } = state;
  return (san) => {
    void edit(
      { kind: 'addMove', variationId, from, san },
      {
        place: (graph) =>
          placeAdded(graph, { variationId, path }, { from, san }),
      },
    );
  };
}

/** Removes the current move from the variation, then says "Removed". */
export function removeMove(state: ScreenState, edit: Edit): () => void {
  const last = state.path.at(-1);
  const { variationId, path } = state;
  return () => {
    if (last === undefined || variationId === null) return;
    void edit(
      { kind: 'removeMove', variationId, from: last.from, san: last.san },
      {
        place: () => ({
          path: path.slice(0, -1),
          message: { key: 'repertoires.builder.removeDone', tone: 'success' },
        }),
      },
    );
  };
}

/**
 * The move the builder row removes, as the move list writes it ("12. Nf3!",
 * R-268), and how many go with it.
 */
export function removalTarget(state: ScreenState): {
  readonly move: string | null;
  readonly count: number;
} {
  const last = state.path.at(-1);
  if (last === undefined || state.variationId === null)
    return { move: null, count: 0 };
  return {
    move: pathMoveText(state.graph, state.variationId, state.path, last),
    count: removalCount(state.graph, state.variationId, last.from, last.san),
  };
}

/** The comment field on the current move; none at a variation root. */
export function commentEditor(
  state: ScreenState,
  edit: Edit,
): CommentEditor | undefined {
  const last = state.path.at(-1);
  if (last === undefined) return undefined;
  const key = moveKey(last.from, last.san);
  return {
    disabled: editsBlocked(state),
    onSave: (comment) =>
      edit({ kind: 'editComment', moveKey: key, comment }, { field: true }),
  };
}

/** The variation list's builder actions: add (and open), rename, delete. */
export function variationBuilder(
  state: ScreenState,
  edit: Edit,
): VariationBuilder {
  const current = state.variationId;
  return {
    disabled: editsBlocked(state),
    onAdd: () => {
      void edit(
        { kind: 'addVariation' },
        {
          place: (graph) => ({
            variationId: graph.variations.at(-1)?.id ?? null,
            path: [],
          }),
        },
      );
    },
    onRename: (variationId, name) =>
      edit({ kind: 'renameVariation', variationId, name }, { field: true }),
    onDelete: (variationId) => {
      void edit(
        { kind: 'removeVariation', variationId },
        {
          place: (graph) =>
            variationId === current
              ? { variationId: graph.variations[0]?.id ?? null, path: [] }
              : {},
        },
      );
    },
  };
}
