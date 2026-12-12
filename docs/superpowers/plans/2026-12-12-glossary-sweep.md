# Glossary naming sweep - plan

Spec: `docs/superpowers/specs/2026-12-12-glossary-sweep-design.md`. Issue
#454. One commit per group, each whole and green, in this order: Coach
view, Fork, Deadline keys, Branch point, Skip origin, Tracked, Paused
(the inversion last); each `refactor: <group> names match CONTEXT.md
(#454)`.

Edit with Edit (`replace_all` per identifier) and Write; move files with
`mv`. No codemod or splice script (docs/agent-team.md).

## Steps

1. **Tracked.** Rename `LearnedMove`, `withLearned`, `useQueuedLearned`,
   `learnedIn`, `noteVariationLearned`, `VariationLearned` (db training),
   `completeLearnedVariations`, `notLearned` and `'training.notLearned'`
   in sources, tests and the chess and domain entry points. Fix doc
   comments that name the old identifiers.
2. **Skip origin.** `knownWithoutLearning` -> `skippedLearnPass` and
   `knownWithoutLearningKeys` -> `skippedLearnPassKeys` in chess, db, web
   and every fixture.
3. **Branch points.** `fork` -> `branches` on `LearnPlanStep`, `forksOf`
   -> `branchPointsOf`, locals, test helper and describe names.
4. **Deadline keys.** Rename the eight `en.json` keys; change the
   `Wording` union in `assignment-status-line.tsx` and its callers; update
   `group-meta.tsx`, `card-meta.tsx`, `summary-line.tsx`. Values unchanged.
5. **Coach view.** `CoachRowFacts`, `CoachRowStatus`, the `*Row` helpers in
   `coach-attention.ts`, `AttentionInput.rows` -> `views`,
   `GroupProgressRow` -> `GroupMemberProgress`.
6. **Fork.** `ownCopyEntries`, `useOwnCopyTitle` (+ file),
   `coach.progress.ownCopyTitle`, `ForkCopy` (+ file and test),
   e2e `makeOwnCopy` / `expectOwnCopyOnToday`, db test `coachCopy`.
7. **Paused.** `active` -> `paused` (inverted) on `TrainingRepertoire` and
   `RecordFacts`; `isTrainingActive` -> `isTrainingPaused` (inverted).
   Every `active: true` becomes `paused: false`, `active: false` becomes
   `paused: true`, every `x.active` read becomes `!x.paused`, and
   `paused: !active` in db `settings.ts` becomes `paused`.
8. **Sweep check.** Grep each old name across `packages/`, `apps/`
   (sources, tests, e2e, fixtures, scripts): no hits outside the "kept"
   lists. `grep -c` en.json old keys: 0.

## Checks

- `node quality/gate.mjs check --static` (includes knip: no renamed export
  left dangling).
- `npx vitest run --project chess --project domain --project web`.
- db tests (`packages/db` changed): Docker, then the db vitest project.
- E2E helpers renamed only; the E2E suite runs in CI.
