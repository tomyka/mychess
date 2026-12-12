# Import preview in chess

Issue #451, part of the #446 audit. The owner ruled (2026-12-12) that it needs
no grilling. A refactor: behaviour stays exactly as it is.

## Problem

`apps/web/src/server/import-preview.ts` decides import rules in web: which
variations the upload adds and how they are titled (R-158), which existing
variations a merge renames (R-159), how skipped games and second answers are
listed (R-54, R-64), which added comments and NAGs show (R-175, R-176) and
what the merge adds. The client's `targetsOf` in
`apps/web/src/app/repertoires/import/import-flow-state.ts` re-applies R-101
(an upload joins only a repertoire of its side) on its own. CLAUDE.md puts
rules in `packages/chess` and `packages/domain`.

## The rulings applied

- R-101: an upload adds to an existing repertoire of its side only.
- R-158, R-159: titles told apart; the preview lists an existing variation a
  merge renames, old and new title.
- R-64, R-54: the summary lists what the import left out, a second answer
  numbered.
- R-175, R-176: the preview lists the comments and NAGs a merge adds that
  show; a move gaining only glyph-less NAGs is left out of the list and its
  count but still makes the file importable (R-115).

## Design

- **chess** `packages/chess/src/repertoire/import-preview.ts`:
  `importPreview({ imported, merge, title })` where `imported` is the
  `ImportedRepertoire`, `merge` is `{ before, merged }` (the repertoire
  before and the `MergedRepertoire`) or null for a new repertoire, and
  `title` is a `VariationTitles` (as `exportPgn` takes it): titles are
  catalogue text, so the caller supplies them. It returns
  `{ summary, variations, renamed, skipped, annotations, added, refusal }`:
  `added` is `{ variations, moves, annotated }` for a merge, null for a new
  repertoire; `refusal` is the R-115 reason or null. The types
  `SkippedGame`, `RenamedVariation`, `ListedAnnotation` and
  `ImportAddition` move with it.
- **chess** `packages/chess/src/repertoire/import-targets.ts`:
  `mayJoin(repertoireSide, uploadSide)` and `importTargets(repertoires,
  side)` (R-101). `mergeInto` refuses through `mayJoin`; the client lists
  targets with `importTargets`. The module imports only graph types, so the
  browser does not reach the ECO table (decision 17, `client-eco.test.ts`).
- **web** `import-preview.ts` keeps the rate limits, request parsing, the
  loads (`ownRepertoire`, `mayAddRepertoire`), the R-162 checks through
  the domain, the save, the refusal mapping, and composing the target
  (`id`, `name`, `version` and chess's `added`). It passes
  `variationLabelOf` as the title. `import-flow-state.ts` drops `targetsOf`.

## Testing

The web unit tests whose logic moves (annotations, skips, renamed, counts)
move to chess with a stub title that makes the rule observable; the web
tests left check the adapter: titles from the real catalogue, the target's
fields, refusals and limits.

## Done means

The web preview file holds only adapter code; `node quality/gate.mjs check`
is green; behaviour of the preview and the feature tests unchanged.
