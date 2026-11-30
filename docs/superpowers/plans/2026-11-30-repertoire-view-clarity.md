# Repertoire page clarity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Test first (superpowers:test-driven-development).

**Goal:** Issue #419, rulings R-260 to R-267.

**Spec:** `docs/superpowers/specs/2026-11-30-repertoire-view-clarity-design.md`.

**Agents:** Tasks 1 and 2 web-dev, in parallel (disjoint files; both add keys to `en.json`, in different namespaces). Task 3 qa. Task 4 ux-designer. Task 5 lead.

**Commands** (from `docs/quality-gates.md`, repo root):
- web unit tests: `pnpm --filter @mychess/web exec vitest run <path>`
- web component tests: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts <path>`
- typecheck: `pnpm -r typecheck`; format and lint: `node quality/fix.mjs`

## Task 1: Move list (R-260, R-261, R-262, R-267 glyphs and scrollbar) - UX

Files: `apps/web/src/app/repertoire-view/move-list.tsx`, `move-rows.ts`, `repertoire-panel.tsx` (MOVES_BOX scrollbar only), their tests, `en.json` (`repertoires.moves`).

- [ ] Variation blocks smaller and muted; main line unchanged.
- [ ] First-level block over 6 half-moves shortened with "... N more" (pure helper in `move-rows.ts` for the split and the hidden count, unit-tested); auto-open while it holds the current move; reset per chapter.
- [ ] Nested run fold chip becomes a "+N" badge with the "N more lines" accessible name; "Fold" when open.
- [ ] Evaluation glyphs in a muted span; accessible name unchanged.
- [ ] Thin scrollbar on the move list box.

## Task 2: Bar, summary, header, frame, coordinates (R-263 to R-266, R-267 coordinates) - UX

Files: `repertoire-frame.tsx`, `board-row.tsx` (or a new `bar-position.tsx`), the views that build the frame (`repertoire-shell.tsx`, the shared and assigned views), `summary-line.tsx`, `standing-line.tsx` if needed, `learn-link.tsx`, `train-here.tsx`, `top-bar.tsx`, `loading-shell.tsx`, the board coordinate CSS, `en.json` (`repertoires.summary` / a bar namespace), their tests.

- [ ] Bar on `lg` while browsing: move label and "ECO · name" on the left (classifyKeys over the path's position keys), truncating; nothing at root besides the steps; hidden below `lg` and in Edit mode.
- [ ] Grid height `--board + --bar + 3rem` on `lg` so the card ends level with the bar; page never scrolls; 1024x768 no sideways scroll.
- [ ] First train link filled (`PRIMARY` compact), the other tonal; Learn this line / chapter as text links with counts.
- [ ] Title `lg:text-lg`; learned bar full width with the words on its row, train links on the next row.
- [ ] Board coordinates one step larger.
- [ ] Loading shell matches.

## Task 3: E2E (qa)

- [ ] Update `apps/web/e2e/repertoire-screen.spec.ts` for R-260 to R-266 ("+N" badge, "... N more", bar text, card bottom level with the bar at 1280x800 and 1191x945, no page scroll at 1024x768).

## Task 4: UX sign-off and design doc (ux-designer)

- [ ] Screenshots at 1280x800, 1440x900, 1191x945, 1024x768 and 390x844, light and dark; fix spacing.
- [ ] Update `docs/design/repertoire-screen.md` (desktop sketch, The move list, the bar, the summary).

## Task 5: Lead

- [ ] `mp-code-review` on the diff since bf646805; gate; commit; push; close #419 with the commit range and CI result.
