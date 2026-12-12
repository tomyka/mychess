# Import preview in chess Implementation Plan

**Goal:** Move the import preview's rules (R-101, R-158/R-159 renames, R-64
skips, R-175/R-176 annotations, what a merge adds) from `apps/web` into
`packages/chess`; web keeps rate limit, load, save and refusal mapping
(issue #451).

**Spec:** `docs/superpowers/specs/2026-12-12-import-preview-in-chess-design.md`.

**Agent:** chess-dev, all tasks; the lead merges.

**Commands** (from the repo root):

- chess tests: `pnpm --filter @mychess/chess exec vitest run src/repertoire`
- web unit tests: `pnpm --filter @mychess/web exec vitest run src/server/import-preview.test.ts`
- the gate: `node quality/gate.mjs check`; mutation: `node quality/gate.mjs mutation`

## File map

| File | Change |
| --- | --- |
| `packages/chess/src/repertoire/import-targets.ts` (+ test) | new: `mayJoin`, `importTargets` (R-101) |
| `packages/chess/src/repertoire/merge.ts` | side refusal through `mayJoin` |
| `packages/chess/src/repertoire/import-preview.ts` (+ test) | new: `importPreview` and its types |
| `packages/chess/src/index.ts` | export them |
| `apps/web/src/server/import-preview.ts` (+ test) | call `importPreview`; adapter tests only |
| `apps/web/src/app/repertoires/import/import-flow-state.ts`, `use-import-flow.ts` | `targetsOf` replaced by chess `importTargets` |

## Tasks

- [ ] 1. `import-targets.ts` test first: same side joins, the other side
  does not, order kept; `mergeInto` uses `mayJoin`.
- [ ] 2. `import-preview.ts` test first, with real PGNs: a new repertoire
  (titles from 0, no renames, no annotations, `added` null); a merge (titles
  from the old variation count, renames only where the title changes,
  skips of import and merge sorted by game and numbered, annotations with
  glyph-less NAGs left out and counted as shown, R-115 refusal with zero
  counts).
- [ ] 3. Web: `previewImport` calls `importPreview`; drop the moved helpers
  and the web tests whose logic moved; keep adapter tests.
- [ ] 4. Client: `importTargets` from chess in `use-import-flow.ts`; drop
  `targetsOf`.
- [ ] 5. Gate, mutation on the new chess files, commit.
