# Glossary naming sweep - design

Issue: #454 (part of the #446 audit). One rename pass so identifiers say
what `docs/CONTEXT.md` says. No behaviour change, no feature work, no
ruling or ADR reopened.

## Rules of the sweep

- Identifiers, file names, message-catalogue keys and test names only.
- User-visible text in `en.json` is not changed. Where the visible text
  itself disagrees with CONTEXT.md it is listed for the owner below.
- Nothing persisted changes: no table, column, enum or migration; no value
  stored in the database, in localStorage, in a URL or a cookie.
- `archive/`, committed migration SQL and dated specs and plans are history
  and stay as they are.
- Where CONTEXT.md gives no term, a neutral technical name is used and
  listed below as such, not as a new product term.

## Old -> new

### "Learned" for Tracked (CONTEXT: Tracked, avoid Learned/known)

| Old | New | Where |
| --- | --- | --- |
| `LearnedMove` | `TrackedMove` | chess `training-day.ts`, `training.ts`, `index.ts`; web `result-queue.ts`, `use-result-sync.ts`, `training-screen.tsx` |
| `withLearned` | `withTracked` | chess `training-day.ts` and tests; web `lib/training-day.ts` |
| `useQueuedLearned` | `useQueuedTracked` | web `use-result-sync.ts`, `training-screen.tsx`, tests |
| `learnedIn` | `trackedIn` | web `result-queue.ts` and tests |
| `noteVariationLearned` | `noteTrackedMove` | db `variation-learning.ts`, `results.ts` |
| `VariationLearned` (db training) | `TrackedMoveNote` | db `variation-learning.ts` |
| `completeLearnedVariations` | `completeTrackedVariations` | db `variation-learning.ts`, `results.ts` |
| `TRAINING_REFUSALS.notLearned` / `'training.notLearned'` | `notTracked` / `'training.notTracked'` | domain `training.ts` and tests, db `training-results.test.ts` (a refusal reason on the wire, not stored, not in `en.json`) |

Kept: `percentLearned`, `standing.learned*`, the `Learned` cell in
`players-list.tsx` and `MoveState` `'learned'`: these are the learned Move
state (R-151, R-177), which CONTEXT keeps.

### "known" for the skip origin

| Old | New | Where |
| --- | --- | --- |
| `knownWithoutLearning` (TrackedReview field, function, TrainingDay set, snapshot field) | `skippedLearnPass` | chess `move-state.ts`, `training-day.ts`, `plain-day.ts`, `today-rows.ts`, `training.ts`, `index.ts`; db `reviews.ts`, `snapshot.ts`; web `server/training.ts`; every fixture that builds one |
| `knownWithoutLearningKeys` | `skippedLearnPassKeys` | db `snapshot.ts` |

`skippedLearnPass` is a neutral name built from CONTEXT terms (Learn pass,
skipped Move state); CONTEXT has no noun for "entered training by I know
this".

### `fork` for a branch point

| Old | New | Where |
| --- | --- | --- |
| `LearnPlanStep.fork` | `LearnPlanStep.branches` | chess `learn-plan.ts`, `learn-session.ts`, tests |
| `forksOf` | `branchPointsOf` | chess `learn-plan.ts` |
| local `forks` / `fork` | `branchPoints` / `branch` | chess `learn-plan.ts`, `learn-session.ts` |
| test helper `forkedAt`, describe "forks (R-282)" | `branchingAt`, "branch points (R-282)" | chess `learn-session.test.ts`, `learn-plan.test.ts` |

Neutral technical name: CONTEXT has no term for a Position where a Variation
holds more than one Move.

### "due" for a Deadline in message keys (CONTEXT: Deadline, avoid due date)

| Old key | New key |
| --- | --- |
| `coach.status.due` | `coach.status.deadlineIn` |
| `coach.status.dueToday` | `coach.status.deadlineToday` |
| `coach.status.dueOn` | `coach.status.deadlineOn` |
| `coach.status.dueShort` | `coach.status.deadlineShort` |
| `coach.groups.assignmentDue` | `coach.groups.assignmentDeadline` |
| `repertoires.list.due` | `repertoires.list.deadline` |
| `repertoires.summary.dueIn` | `repertoires.summary.deadlineIn` |
| `repertoires.summary.dueToday` | `repertoires.summary.deadlineToday` |

`assignment-status-line.tsx` passes its `Wording` straight to `t()`, so the
union follows the keys: `'due' | 'deadline' | 'dueShort'` becomes
`'deadlineIn' | 'deadline' | 'deadlineShort'`, with its callers
(`progress-view.tsx`, `repertoire-cards.tsx`, `groups/[groupId]/assigned-section.tsx`).

Kept: keys where "due" is a Due Review (`nav.todayDue`, `coach.attention.duePile`,
`coach.players.column.due`, `coach.progress.cellDue`, `coach.progress.part.due`,
`training.*Due*`, `standing.learnedDue`, `today.dueCount`), and the `due`
colour token and `data-tone="due"` (design tokens and test hooks, not glossary).

### "Row" for Coach view (CONTEXT: Coach view, avoid progress row)

| Old | New | Where |
| --- | --- | --- |
| `CoachRowFacts` | `CoachViewFacts` | domain `coach-attention.ts` |
| `CoachRowStatus` | `CoachViewStatus` | domain `coach-view.ts`, `coach-attention.ts`, `coach-player-page.ts`, tests |
| `LiveRow`, `DatedRow`, `overdueRow`, `nearRow` | `LiveView`, `DatedView`, `overdueOf`, `nearOf` | domain `coach-attention.ts` |
| `AttentionInput.rows` | `AttentionInput.views` | domain `coach-attention.ts` and test; web `server/coach-pages.ts` |
| `GroupProgressRow` | `GroupMemberProgress` | db `progress/coach-progress.ts`, `index.ts` |

Kept: `GroupProgress.rows` (the group grid's rows, a layout word),
`coachRows` and `CoachRow` in settings (a list of the player's Coaches, not
a Coach view), `TodayRow` (Today, not coaching).

### "copy" for Fork (CONTEXT: Fork; the UI label "Own copy" is ruled, R-226)

| Old | New | Where |
| --- | --- | --- |
| `ownCopyEntries` | `forkEntries` | domain `coach-player-page.ts` |
| `useOwnCopyTitle`, `coach/own-copy-title.ts` | `useForkTitle`, `coach/fork-title.ts` | web `shared-repertoire-view.tsx`, `progress-view.tsx`, `repertoire-cards.tsx` |
| key `coach.progress.ownCopyTitle` | `coach.progress.forkTitle` | `en.json`, `fork-title.ts` |
| `ForkCopy`, `assigned/[id]/fork-copy.tsx` (+ test) | `MakeFork`, `assigned/[id]/make-fork.tsx` | web `assigned-manage-screen.tsx` |
| e2e `makeOwnCopy`, `expectOwnCopyOnToday` | `makeFork`, `expectForkOnToday` | `e2e/support/progress.ts`, `assignments.spec.ts`, `forks.spec.ts`, `coach-progress.spec.ts` |
| db test `coachCopy` | `coachRepertoire` | `packages/db/test/assignment-player.test.ts` (it loads the Coach's Repertoire; "copy" collides with Assignment's avoid list) |

Kept: broadcast "official copy" (`OfficialCopyGame`, `copyKey`, `copyTour`;
CONTEXT's own Community broadcast wording), test-database copies, clipboard
`copy`.

### "Active" as the opposite of Paused (CONTEXT: Paused)

| Old | New | Where |
| --- | --- | --- |
| `TrainingRepertoire.active` | `TrainingRepertoire.paused` (inverted) | chess `scope.ts`, `queue.ts`, `learn-plan.ts`, `learn-outlook.ts`; db `entries.ts`, `player-training.ts`, `results.ts`, `settings.ts`; web `lib/training-day.ts`, `lib/training-data.ts`, `server/training.ts`; every fixture |
| `RecordFacts.repertoire.active` | `.paused` (inverted) | domain `training.ts` and tests |
| `isTrainingActive(pausedAt)` | `isTrainingPaused(pausedAt)` (inverted) | domain `assignment.ts`, `index.ts`; db `entries.ts`, `player-training.ts`; web `server/training.ts` |

The flag travels server to browser as page data only; it is never stored.

Kept: `active` on Invites, Coach links, sessions and game filters (other
concepts).

## Not renamed, for the owner

Answered by the owner on 2026-12-12; each item says what was done.

- **Persisted:** the training result kind `'learned'` (`TrainingResult.kind`,
  queued in localStorage under `mychess.results.*` and posted to the server)
  means "a Learn pass finished, the Move is now Tracked". Renaming it needs a
  queue migration in the browser. **Done:** it is `'tracked'`, as are the
  chess `LearnState` step and `LearnEmit` kind for the same event; migration
  0035 rewrites stored `review_results.kind` and its check; the result schema
  reads a queued or posted `'learned'` as `'tracked'`.
- **Learn step kind `'known'`** (`LearnPlanStep.kind`, in memory only): a
  Move tracked before or planned earlier in the same plan. "known" is on
  Tracked's avoid list, but "tracked" would be wrong for a planned Move;
  CONTEXT has no term. Needs a name from the owner. **Done:** the owner
  named it `'covered'`: `LearnStepKind`, `playCovered`, the web drill's
  status and prompt key and the message key `training.learn.covered` (its
  text unchanged).
- **Visible text that says "due" for a Deadline** (values unchanged):
  `coach.status.deadlineIn` "Due {date} · in N days", `deadlineToday` "Due
  today", `deadlineOn` "Due {date}", `deadlineShort` "due {date}";
  `coach.groups.assignmentDeadline` "{name} due {date}";
  `repertoires.list.deadline` "due {date}"; `repertoires.summary.deadlineIn`
  / `deadlineToday`; `coach.attention.deadlineNear` "due today / due in N
  days". CONTEXT: Deadline, avoid "due date". **Done:** each now says
  "Deadline" ("Deadline {date} · in N days", "Deadline today", "deadline
  {date}", "{name} deadline {date}", "deadline today / deadline in N days").
- **CONTEXT.md itself** says "a Review of an active Repertoire" under Next
  due, which this sweep reads as "not paused". **Done:** it says "a Review
  of a Repertoire that is not paused".
