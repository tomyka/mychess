# Chapter learning and the repertoire page's chapter list (#425)

Status: approved by the owner in brainstorming, 2026-12-01.

## Goal

Learning new moves happens one chapter at a time. The daily limit counts
chapters, not moves. The repertoire page lists chapters without moves and
shows a chapter's moves only once it is opened. "I know this" is dropped.

## Owner decisions (to record as rulings R-269 to R-275)

1. **R-269 Chapters a day.** The daily new-move limit becomes "Chapters a
   day": 0-5, default 1, a player default plus an optional number per
   repertoire (the R-238 shape); 0 means review only for that repertoire.
   Starting a chapter uses one; continuing the chapter in progress uses
   none. Existing "new moves a day" values are not carried over: every
   player and repertoire starts at the default. A learn session teaches the
   whole chapter's new moves, with no daily cut. Supersedes the new-move
   limit of R-62, R-146 and R-238's number, and R-144's daily cut.
2. **R-270 One chapter at a time.** Per player and repertoire, at most one
   chapter is in progress: from the learn session that starts it until it
   has no untracked own-side new moves (R-181 "tracked"). While one is in
   progress, no other chapter of that repertoire can start learning; the
   page says which chapter to finish. A chapter is started only by a learn
   session, so a move tracked through a transposition never starts or locks
   a chapter.
3. **R-271 Coach edits.** A coach edit that adds moves to a completed
   chapter does not reopen it; its new moves wait until the player starts
   it again with Learn variation (which uses a chapter from the day's
   limit). An edit that removes a chapter's last untracked moves completes
   it.
4. **R-272 Chapter scope only.** Learning starts at chapter scope only.
   "Learn N today" on the repertoire page and "Learn this line" are
   removed. Supersedes R-206's line half and R-264's Learn today.
5. **R-273 Learn outside the page.** Today's hero, Today's rows and the
   repertoire cards keep a Learn button labelled "Learn 1 chapter". It
   starts the repertoire's chapter in progress, else its next chapter in
   chapter order with untracked new moves, when the day's limit allows.
   R-145 still picks the repertoire for the hero. The learn session's
   header names the chapter. Refines R-221, R-239, R-243.
6. **R-274 No "I know this".** "I know this" is removed everywhere: the
   move, line and chapter choices, their confirmation, and "Learn again".
   Supersedes R-58, R-147, R-227. Moves already skipped keep their Reviews
   and count as skipped for the coach until first graded (R-151, R-178).
7. **R-275 Repertoire page.** The panel opens on the chapter list (the
   summary, then chapter rows with progress) and shows no move list.
   Opening a chapter shows "All chapters" back, the chapter's title and
   progress, then its moves. Review N for the whole repertoire stays the
   panel's one filled button at the top (R-264). On a desktop the bar under
   the board holds the step buttons and "Learn variation (N)" only; the
   current move and opening text leave it (amends R-253, supersedes R-263).
   Below `lg` the layout is unchanged except for these rules; Learn
   chapter sits under the move list. Build mode navigates the same way.

## Design

### packages/chess

- **New `training/chapter-learning.ts`**, pure, the one home of R-269 to
  R-271:
  - `ChapterLearning { repertoireId, chapterId, startedAt, completedAt: Date | null }`.
  - `isComplete(record, graph, tracked)`: `completedAt` set, or the
    chapter has no untracked own-side moves.
  - `inProgress(records, repertoire, tracked)`: the open record of that
    repertoire that is not complete, or none.
  - `startedOn(records, repertoireId, day)`: chapters started that day
    (Europe/Vilnius day, as the Allowance's day today).
  - `chapterToLearn(...)`: the chapter in progress, else the first chapter
    in chapter order with untracked new moves, else none.
  - `canLearn(chapterId, ...)`: success (`continue` or `start`) or a
    refusal: `chapter-in-progress` (with its chapter id),
    `no-chapters-left-today`, `nothing-new`.
- **`allowance.ts`** counts chapters: `CHAPTERS_PER_DAY = {min 0, max 5}`,
  `DEFAULT_CHAPTERS_PER_DAY = 1`; the default and the per-repertoire number
  as now; started chapters replace taught moves.
- **`learn-plan.ts`** plans one chapter: every untracked new move of it, as
  lines from its root (walk tree paths as now). The line focus goes.
- **`learn-outlook.ts`** asks `chapter-learning` which chapter each
  repertoire would teach; the hero, Today's rows, the cards and the
  training screen read that one answer.
- **"I know this"** code paths in `answers.ts`, `learn.ts`, `training.ts`
  and the index go. `knownWithoutLearning` stays a read, for moves skipped
  before the change.

### packages/domain

- `know-scope.ts` goes. R-145 learn order unchanged.

### packages/db

- **Table `chapter_learning`**: `player_id`, `repertoire_id`,
  `chapter_id` (FK to the chapter, cascade delete), `started_at`,
  `completed_at` (nullable). Partial unique index: one row with
  `completed_at IS NULL` per player and repertoire. Repository: start
  (insert, inside the action's transaction after `canLearn`), complete
  (set `completed_at` in the transaction that records the chapter's last
  new move as learned), and read for the snapshot. A stale open row that
  reads as complete is closed on the next start in that repertoire.
- **Settings**: `accounts.new_per_day` and
  `repertoire_training_settings.new_per_day` are dropped and replaced by
  `chapters_per_day` (accounts: not null, default 1, check 0-5; per
  repertoire: nullable override, check 0-5). Values are reset (R-269).
- `training/know.ts` goes.

### apps/web

- **Screen state**: `chapterId: null` is the list view and the initial
  state; selecting a row opens the chapter; "All chapters" returns. Build
  mode the same.
- **Panel**: list view = summary + chapter rows (progress; a locked row
  says "Finish <chapter> first" or "No chapters left today"). Chapter view
  = back link, title and progress, moves, notes.
- **Bar (lg)**: steps and `LearnChapterButton`; the button is disabled
  with its reason when `canLearn` refuses, and absent when the viewer does
  not train the repertoire or it is paused. `BarPosition` goes.
- **Summary**: Review N only.
- **Removed**: `learn-link`'s line link, `know-this`, `know-choice`,
  `know-actions`, the summary's Learn today.
- **Learn route**: `/training?mode=learn&r=<id>[&chapter=<id>]`; without a
  chapter, `chapterToLearn`. The start action authenticates, loads, calls
  `canLearn`, saves the record.
- **Labels**: "Learn 1 chapter" (hero, Today rows, cards), the session
  header names the chapter, Settings "Chapters a day". All text in the
  message catalogue.

### Docs

- Rulings R-269 to R-275 in `docs/owner-rulings.md`.
- `docs/CONTEXT.md`: Chapter in progress, Chapters a day; remove
  "I know this" terms.
- `docs/design/repertoire-screen.md` updated for the list/chapter views
  and the bar.

## Testing

- `chapter-learning`: unit and property tests (at most one in progress per
  repertoire; starts never exceed the day's limit; a transposition never
  starts or locks a chapter; a coach edit adding moves to a completed
  chapter leaves it complete; removing the last untracked moves completes
  it).
- `learn-plan` / `learn-outlook`: whole chapter, no cut.
- db: repository tests (one open row index, cascade on chapter delete,
  completion in the record transaction, settings range).
- web: list and chapter views, back link, locked rows, disabled Learn
  chapter with reason, Today and card labels.
- E2E: rewrite `training-learn` and `repertoire-clarity`; delete
  `training-know` and the know parts of `training-cast`.

## Out of scope

- Splitting very large chapters across days (owner chose whole-chapter
  sessions).
- Chapter-scoped review (owner kept review at repertoire level).
