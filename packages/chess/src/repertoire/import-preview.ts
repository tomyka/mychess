/**
 * What the import summary shows before the player confirms (R-64): what the
 * file holds, the variations it brings, the existing variations a merge
 * renames (R-159), what the import left out (R-54), and the comments and
 * NAGs a merge adds that show (R-175, R-176). Titles are catalogue text, so
 * the caller titles the variations (`VariationTitles`, as `exportPgn` takes).
 */
import type { VariationTitles } from '../pgn/export-pgn';
import type { FileGame } from '../pgn/game-list';
import type { ImportedRepertoire, NoGameSelected } from '../pgn/import-pgn';
import type { Skipped, SkipReason } from '../pgn/skipped';
import type { RepertoireGraph, Side } from './graph';
import type { AddedAnnotation, MergedRepertoire, NothingToAdd } from './merge';
import { hasGlyph } from './nags';
import { numberedMove, START_NUMBERING } from './notation';
import { summarize, type RepertoireSummary } from './summary';

/**
 * A game the import left out, or the part of it below a second answer
 * (R-54, R-64), as the summary lists it.
 */
export interface SkippedGame {
  /** The game's 1-based position among the file's games. */
  readonly game: number;
  readonly reason: SkipReason;
  /**
   * The move at fault as players read it: a second answer numbered ("5... a6",
   * "2. Bf4"), any other move as the file wrote it ("Nxe4"); null for none.
   */
  readonly moveText: string | null;
}

/** An existing variation whose title a merge changes (R-159). */
export interface RenamedVariation {
  readonly from: string;
  readonly to: string;
}

/**
 * An annotation (a comment, NAGs or both) a merge adds to a move the
 * repertoire already has (R-176), as the preview lists it: the move as
 * players read it ("8. Qxc4!", with the glyphs of the NAGs it gains,
 * R-175), and the comment it gains or null.
 */
export interface ShownAnnotation {
  readonly move: string;
  readonly comment: string | null;
}

/** What a merge adds to the repertoire it was merged into. */
export interface ImportAddition {
  readonly variations: number;
  readonly moves: number;
  /** The moves listed in `annotations`: those whose addition shows. */
  readonly annotated: number;
}

/** The import summary's content (R-64). */
export interface ImportPreviewBody {
  /** What the file holds, alone: for a merge too, not the merged repertoire. */
  readonly summary: RepertoireSummary;
  /**
   * The titles of the variations the upload brings, in order, as the
   * repertoire page will show them after the import (R-158).
   */
  readonly variations: readonly string[];
  /** The existing variations whose title the merge changes (R-159). */
  readonly renamed: readonly RenamedVariation[];
  readonly skipped: readonly SkippedGame[];
  /** The comments and NAGs a merge adds that show (R-175, R-176). */
  readonly annotations: readonly ShownAnnotation[];
  /** What a merge adds; null for a new repertoire. */
  readonly added: ImportAddition | null;
  /** The file's valid games, each marked as selected or not (R-324). */
  readonly games: readonly FileGame[];
  /**
   * Why Import is refused: nothing to add (R-115), or no game selected
   * (R-324); null when it is not.
   */
  readonly refusal: NothingToAdd['reason'] | NoGameSelected['reason'] | null;
}

/** An import merged into an existing repertoire, `before` the merge. */
interface ImportMerge {
  readonly before: RepertoireGraph;
  readonly merged: MergedRepertoire;
}

export interface ImportPreviewInput {
  readonly imported: ImportedRepertoire;
  /** The merge into an existing repertoire; null for a new one. */
  readonly merge: ImportMerge | null;
  readonly title: VariationTitles;
}

/**
 * The titles of `graph`'s variations from the `from`th on, as the
 * repertoire page will show them once `graph` is saved (R-158).
 */
const titlesFrom = (
  graph: RepertoireGraph,
  from: number,
  title: VariationTitles,
): string[] => graph.variations.slice(from).map(title(graph));

/**
 * `before`'s variations whose title differs in `after`, the repertoire a
 * merge made of it (R-159): each with its old and new title.
 */
function renamedBy(
  before: RepertoireGraph,
  after: RepertoireGraph,
  title: VariationTitles,
): RenamedVariation[] {
  const was = title(before);
  const becomes = title(after);
  return before.variations
    .map((variation) => ({ from: was(variation), to: becomes(variation) }))
    .filter(({ from, to }) => from !== to);
}

/**
 * The move a skip names as players read it: a second answer of `side` with
 * its full-move number ("5... a6" for Black, "2. Bf4" for White), any other
 * as the file wrote it, or null.
 */
const skippedMove = (skipped: Skipped, side: Side): string | null =>
  skipped.reason === 'pgn.secondAnswer'
    ? numberedMove(skipped.move, side, skipped.san)
    : (skipped.san ?? null);

/** `skipped` as the summary lists it, in game order, each move numbered. */
const listedSkips = (skipped: readonly Skipped[], side: Side): SkippedGame[] =>
  [...skipped]
    .sort((a, b) => a.game - b.game)
    .map((item) => ({
      game: item.game,
      reason: item.reason,
      moveText: skippedMove(item, side),
    }));

/**
 * The added annotations the preview lists: each that shows something, a
 * comment or a NAG's glyph (R-175). A move gaining only glyph-less NAGs
 * ($146) would read as nothing new, so it is left out of the list and of
 * the `annotated` count; the file still adds it, so the merge does not
 * refuse it as nothing to add (R-115).
 */
const shownAnnotations = (
  added: readonly AddedAnnotation[],
): ShownAnnotation[] =>
  added
    .filter(({ comment, nags }) => comment !== null || hasGlyph(nags))
    // `ply` counts from White's first move: the start position's numbering.
    .map(({ ply, san, nags, comment }) => ({
      move: START_NUMBERING.text(ply, { san, nags }),
      comment,
    }));

/** A new repertoire's preview: the import as it stands. */
const newPreview = (
  imported: ImportedRepertoire,
  title: VariationTitles,
): ImportPreviewBody => ({
  summary: summarize(imported.graph),
  variations: titlesFrom(imported.graph, 0, title),
  renamed: [],
  skipped: listedSkips(imported.skipped, imported.graph.side),
  annotations: [],
  added: null,
  games: imported.games,
  refusal: null,
});

/**
 * The preview of a selection that takes none of the file's games (R-324):
 * nothing held, nothing brought, the games skipped, and every game listed
 * so the Player can select again; Import is refused.
 */
export const unselectedPreview = (
  { games, skipped, reason }: NoGameSelected,
  side: Side,
): ImportPreviewBody => ({
  summary: summarize({ side, variations: [], moves: [] }),
  variations: [],
  renamed: [],
  skipped: listedSkips(skipped, side),
  annotations: [],
  added: null,
  games,
  refusal: reason,
});

/** The preview of merging `imported` into `merge.before`. */
function mergedPreview(
  imported: ImportedRepertoire,
  { before, merged }: ImportMerge,
  title: VariationTitles,
): ImportPreviewBody {
  const addition = merged.added;
  const annotations = shownAnnotations(
    addition.ok ? addition.value.annotations : [],
  );
  return {
    summary: summarize(imported.graph),
    variations: titlesFrom(merged.graph, before.variations.length, title),
    renamed: renamedBy(before, merged.graph, title),
    skipped: listedSkips(
      [...imported.skipped, ...merged.skipped],
      imported.graph.side,
    ),
    annotations,
    added: {
      variations: addition.ok ? addition.value.variations : 0,
      moves: addition.ok ? addition.value.moves : 0,
      annotated: annotations.length,
    },
    games: imported.games,
    refusal: addition.ok ? null : addition.refusal.reason,
  };
}

/**
 * What the import summary shows (R-64): `imported` as a new repertoire, or
 * merged into an existing one (R-101), its variations titled by `title`.
 */
export const importPreview = ({
  imported,
  merge,
  title,
}: ImportPreviewInput): ImportPreviewBody =>
  merge === null
    ? newPreview(imported, title)
    : mergedPreview(imported, merge, title);
