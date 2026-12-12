# Review replays the line: plan

Spec: `docs/superpowers/specs/2026-12-12-review-replay-design.md`.
Issue: #489. Ruling R-308.

Each task is test first.

## Tasks

1. [x] lead: R-308 in `docs/owner-rulings.md`, R-143 marked as amended.
2. [x] web-dev: `line-replay.ts` and its unit tests (start, none, chained,
   the steps and their end).
3. [x] web-dev: the replay in `review-drill-state.ts` (`replay`,
   `advanced`, `skipped`, `replayedAgain`, `playedMoves`, the frame's
   `asks`), `slideMs` in `use-drill.ts`, the 300 ms step in
   `use-review-drill.ts`.
4. [x] web-dev - UX: `use-line-replay.ts` (any key skips, reduced motion
   skips at once), the board press and the break's resume through
   `drill-shell.tsx`, the `training.review.leadIn` text.
   Component tests: `review-replay.test.tsx`; `review-drill.test.tsx`
   under reduced motion.
5. [ ] ux-designer: a row for the review replay in the Move feedback
   table of `docs/design/training-screen.md`, and visual sign-off.
6. [x] Static gate (`node quality/gate.mjs check --static`), web component
   tests (`cd apps/web && pnpm exec vitest run --config
   vitest.component.config.ts`), the review E2E journeys, commit.
