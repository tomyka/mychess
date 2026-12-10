# Review budget and paces, slice 1: plan

Spec: `docs/superpowers/specs/2026-12-09-review-budget-and-paces-design.md`.
Rulings: R-300 to R-304. Issue: #480.

Slice 2 (rating-based suggestion, move-up and move-down suggestions, the
deadline message, FSRS fuzz) is not approved and is not in this plan.

## Decisions taken while planning (R-304)

- The pace is derived from the four numbers, not stored: it is the named pace
  whose numbers all match, else Custom. So there is no `pace` column and
  "editing a number sets custom" holds by construction.
- The column `accounts.session_size` keeps its name; it is the review budget
  in code (`reviewBudget`). This avoids a rename migration the cloud session
  cannot test. The migration only adds `break_every` and `learning_hold`.
- A learn pass does not count as a Review today: a Review counts once it was
  graded at least once (`reps >= 2`) and its last review is in the day.
- The learning hold is applied at Today's hero (the Learn button becomes
  "Learn anyway"); the learn screen itself still continues a variation in
  progress.

## Tasks

1. [x] chess: `pace.ts` (`PACES`, `paceOf`, `settingsOf`), `budget.ts`
   (`reviewedToday`, `budgetLeft`, `catchUpDays`, `learningHeld`, `forecast`),
   `buildQueue` ordered by lowest retrievability and cut at the budget left,
   `reviewLimits(budget, reviewedToday)` for every scope.
2. [x] domain: settings schema (`reviewBudget`, `breakEvery`, `learningHold`),
   parse, defaults (Steady), `paceOfSettings`.
3. [x] db: migration `0031_review_budget_and_pace`, account columns, settings
   repository, snapshot `reviewedToday`.
4. [x] web: server limits from the budget left, Today summary (`waiting`,
   `catchUpDays`, `learningHeld`), Today hero backlog and "Learn anyway",
   settings pace picker and numbers, catalogue strings.
5. [x] docs: R-302 to R-304, CONTEXT.md terms, ADR 0004 line.
6. [x] web: session break screen after `breakEvery` Reviews (Keep going, Stop
   for today) and the 7-day forecast on the done screen (`forecast`); Continue
   stops once the budget is spent.
7. [x] web: repertoire card shares, the "Pace: Steady" chip on Today.
8. [x] web: onboarding pace choice, in the same screen as the name rather than a separate step: nothing preselected, skippable, keeps Steady.
9. [x] E2E: the existing journeys are updated (G-M1-4, D-M1-5, sign-in,
   settings, FIDE search) and green in CI (c88c0e8); `training-pace.spec.ts`
   adds the onboarding pace choice and a Gentle session's break after 5,
   green in CI (1bcecb0).
10. [x] db tests (Testcontainers): run and green in CI (c88c0e8).
