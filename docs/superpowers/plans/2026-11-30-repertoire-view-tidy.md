# Repertoire page tidy (Option A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Test first (superpowers:test-driven-development).

**Goal:** Issue #415, rulings R-253 to R-256: bar under the board on desktop with the steps and "I know this"; inline move list with folded deep variations at every width; learned bar and short daily-limit line on desktop; wider desktop panel.

**Spec:** `docs/superpowers/specs/2026-11-30-repertoire-view-tidy-design.md`.

**Agents:** Tasks 1 and 2 web-dev, in parallel (disjoint files). Task 3 qa. Task 4 ux-designer. Task 5 lead (mp-code-review, gate, commit, push, close #415).

**Commands** (repo root):
- web unit tests: `pnpm --filter @mychess/web exec vitest run <path>`
- web component tests: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts <path>`
- typecheck: `pnpm -r typecheck`; format and lint: `node quality/fix.mjs`

## Task 1: Inline move list and folding (R-254, R-255)

Files: `apps/web/src/app/repertoire-view/move-list.tsx`, `move-rows.ts` and their tests.

- [ ] Tests: the main line renders inline (no `MovesRow` grid); a run of variations renders as blocks after its move and the main line resumes with "5..."; a variation inside a variation renders as a "+N lines" button (`aria-expanded="false"`) with the right N; clicking opens it; a current path inside a folded run shows it open; chapter change resets.
- [ ] Remove `rowsOf`, `MovesRow`, `Row` (knip must stay clean); add a pure helper for the line count of a run and "path inside run" (unit-tested in `move-rows.test.ts`).
- [ ] Keep chip sizes, weights, glyphs, labels, `revealInScroller`.

## Task 2: Desktop bar, "I know this" in it, summary, panel width (R-253, R-256)

Files: `repertoire-frame.tsx`, `board-row.tsx`, `train-here.tsx` (split the "I know this" control out so it can be placed twice), `summary-line.tsx`, `chapter-list.tsx` / `chapter-row.tsx` (wrap on lg), `repertoire-shell.tsx` and the views that build the frame, `loading-shell.tsx`, the en.json catalogue, and their tests.

- [ ] Frame: a board-bar cell after the board cell; on `lg` in column 1 under the board; holds the board row and the builder row; board width formula subtracts the bar (Edit mode the larger budget); panel 26rem on this page; phone height budget identical (panel basis less the board row).
- [ ] "I know this" control: placed in the bar on `lg` while browsing (popover opening upward, Escape/outside click close, focus handling), under the move list below `lg` (current place); one copy hidden per width. Learn this line / chapter stay under the moves at every width.
- [ ] Summary on `lg`: `StandingLine` with its bar; the short daily-limit line ("Today's {count} new moves are done." + "Change" link); phone unchanged.
- [ ] Chapter line wraps on `lg` instead of truncating.
- [ ] Loading shell matches the new frame so the board does not jump.

## Task 3: E2E (qa)

- [ ] Update `apps/web/e2e/repertoire-screen.spec.ts` (and any spec asserting the two-column rows or "I know this" placement) for R-253 to R-255; add a desktop check that the steps and "I know this" sit under the board and the page does not scroll at 1280x800 and 1024x768; a folding check.

## Task 4: UX sign-off and design doc (ux-designer)

- [ ] Screenshots at 1280x800, 1440x900, 1024x768 and 390x844, light and dark; fix spacing.
- [ ] Update `docs/design/repertoire-screen.md` (desktop sketch, panel order, The move list, decision 7, folding).

## Task 5: Lead

- [ ] `mp-code-review` on the diff since 81320a9b; gate; commit; push; close #415 with the commit range and CI result.
