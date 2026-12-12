# Tests assert state - plan

Spec: `docs/superpowers/specs/2026-12-12-tests-assert-state-design.md`.
Issue: #461.

1. Count every class-reading `expect` in `apps/web/src` (343 in 78 files)
   and classify each: (a) state, (b) layout fixed by a ruling, (b')
   accessibility, (c) styling, (d) shared constant, (e) not Tailwind.
2. For each (a): add the `data-*` attribute to the component, written from
   the same key as the class, and assert the attribute. Cover every value.
3. For each (b) and (b'): keep the check; name the ruling, the design
   README or the WCAG criterion in the test name or its `describe`.
4. For each (c): delete it, or replace it with a role or text check where
   the test had a behaviour to prove.
5. Leave (d) and (e).
6. The training and board files (#489 works there) last, with the smallest
   edits: `done-summary`, `empty-panel`, `drill-panel` and the training,
   review-drill, training-frame and move-entry tests.
7. Check: `node quality/gate.mjs check --static`, `npx vitest run --project
   web`, the recount (111 left, all in (b), (b'), (d), (e)).
