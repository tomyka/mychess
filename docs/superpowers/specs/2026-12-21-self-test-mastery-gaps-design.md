# Self-test, mastered share and own-game gaps - design

Issue: #513 (brainstorm, Chessbook comparison). Owner decisions,
2026-12-21: rulings R-321, R-322, R-323. Three slices, built in this order,
each its own issue.

Chessbook's wiki was not reachable from the session (network allowlist),
so the comparison was made from the owner's screenshots only.

## The rulings applied

- **R-321 Self-test**: the Player self-tests a repertoire or one variation
  before a game. Every own-side move is asked, learned or not. At the end
  the Player sees a score and the missed moves. Nothing changes: no
  Review, Lapse, Allowance or budget, nothing stored, no coach.
- **R-322 Mastered share**: own-side moves that are learned (R-151) with
  retrievability >= 90% today, over all own-side moves.
- **R-323 Own-game gaps**: opponent moves in the Player's Imported games
  that leave the repertoire where it had prepared the position, most
  frequent first. Own repertoires offer adding a line. Assigned ones are
  read-only, with nothing sent to the coach.
- Unchanged: the learn pass (R-22, R-144, R-269), Review (R-300), Practice
  (R-320), and "I know this" stays removed (R-274).

## Slice 1: Self-test (R-321)

### Lead decisions (open to veto)

- **Moves asked**:
  - Every own-side move of the scope, in line order, each key once.
  - The same walk as Practice, without the tracked filter.
  - A paused assignment has nothing to test, as with Practice (R-46).
- **No size limit, no budget, no break.** An End button finishes early
  and scores what was answered.
- **A miss**:
  - The right move is shown with an arrow and the Player plays it, as
    after a lapse (R-59), then the test goes on.
  - No repeat in the session: it is a test, not a drill.
  - A hint counts as a miss.
- **Score**: moves right first time over moves answered, shown as "17 of
  20 right". The missed moves are listed by line, each with its position.
- **End screen actions**:
  - "Test the missed moves again" starts a self-test over only those
    moves.
  - "Done" goes back to the repertoire.
  - There is no Practice link: Practice covers tracked moves only, and a
    missed move may be untracked.
- **Entry points**:
  - A "Test yourself" action on the repertoire summary, beside Practice.
  - The same on each variation row.
  - Shown whenever the scope has an own-side move, tracked or not.
- **Presentation**: the review screen (replay R-308, the segmented header
  R-311) with the header "Test". It never sends a result: no sync and no
  unsynced banner.
- Each Lapse counts once, even when a key is shared across repertoires.

### Design

- **`packages/chess`**:
  - `training/self-test.ts`: `selfTestItems(day)`. This generalises
    `practiceItems` with a `tracked` filter flag, so the walk is shared,
    not copied.
  - A `'test'` `SessionMode` in `review-session.ts`. Answers emit no
    result, nothing is graded and there are no repeats.
  - `selfTestScore(session)` returns `{ right, answered, missed }`.
  - `startState` gets a `'test'` mode, which returns `noMoves` when the
    scope has no own-side move.
- **`apps/web`**:
  - Route mode `'test'` in `lib/routes/training.ts`.
  - `TEST_RULES` in `use-review-drill.ts`, which skips `ResultSync`.
  - A `SelfTestDone` panel.
  - "Test yourself" links in `summary-line.tsx` and `variation-row.tsx`.
  - Catalogue keys in `en.json`.
- **No db or domain change**: nothing is stored.

### Testing

- `self-test.test.ts`:
  - Untracked and tracked moves are both asked, in line order, once.
  - A paused repertoire is excluded.
  - The variation focus is respected.
- `review-session` test mode:
  - A right answer emits nothing.
  - A miss emits nothing and is not repeated.
  - The score counts first-time answers.
- Web component tests:
  - The links render.
  - The done panel lists the missed moves.
  - No sync call is made.
- E2E `training-self-test.spec.ts` (@mobile):
  - Test a variation with one deliberate miss.
  - Check the score and the missed list.
  - Check that the due count on the repertoire did not change.

## Slice 2: Mastered share (R-322)

### Lead decisions (open to veto)

- **Shown to the Player**:
  - On the repertoire page summary, and on the counts line under the
    four-state bar on Today and My repertoires rows (R-311), as "8%
    mastered".
  - Not on the coach dashboard for now. Whether the coach sees it is the
    owner's call later.
- **"Today" means at page load**: retrievability is taken at `now`, as
  Mastered (R-56) already is.
- **Rounding**: rounded down, so 100% means every move. Hidden when the
  repertoire has no learned move.
- **The four-state bar stays as it is**: mastered is a share, not a fifth
  state (R-151).

### Design

- **`packages/chess`**:
  - `training/progress.ts`: `masteredShare(repertoire, reviews, now)`,
    using `MASTERY_RETENTION` and the same own-move walk as
    `coach-progress`.
  - The result is added beside `ProgressCounts` in the repertoire entry
    (`TrainingRepertoireEntry`), not inside the four counts.
- **`packages/db`**: `training/entries.ts` carries the share. It is
  computed from data already loaded, with no query change.
- **`apps/web`**: the counts line and the summary, plus a catalogue key.

### Testing

- Unit tests:
  - Retrievability just below and at 0.9.
  - Due and skipped moves excluded.
  - Rounding down.
  - No learned move.
- A component test of the counts line.

## Slice 3: Own-game gaps (R-323)

### Lead decisions (open to veto)

- **A gap** is an opponent move in an Imported game of the repertoire's
  side, played at a position where:
  1. the game reached it with the Player's own move from this
     repertoire, and
  2. the repertoire has at least one opponent reply there, but not the
     one played.
- **Lines that simply end are not gaps.** A position where the repertoire
  has no reply at all is the end of a prepared line, so playing on there
  is not a gap.
- **Only the first gap of each game counts.**
- **Which games**:
  - The Imported games of the last 12 months (R-296).
  - Games from before the Player's own deviation count only up to the
    deviation. After a Player mistake (R-318) the game is out of book by
    the Player's own doing.
- **Ranking**: number of games, then the most recent game. Each gap shows
  the position, the opponent move, the game count, and a link to the most
  recent game.
- **Shown**:
  - A "Gaps from your games" section on the repertoire page, the top 10
    with "Show all".
  - A count on the summary.
  - The section is hidden when there are no Imported games or no gaps.
- **Add a line** (own repertoires only):
  - Opens the builder at the gap's position with the opponent move
    played.
  - The Player adds their answer there. Nothing is filled in
    automatically.
- **Assigned repertoires** show the same list read-only, with no action.
- **Privacy**: Imported games stay private (R-283), so the gaps are never
  shown to a coach.

### Design

- **`packages/chess`**:
  - `training/game-gaps.ts`: `gameGaps(graph, traces)` returns the ranked
    gaps.
  - Traces hold only the Player-to-move positions (`gameTrace`). The
    opponent's move is recovered between consecutive trace positions by
    replaying the Player's move and matching the next position key among
    the legal replies, with chess.js.
- **`packages/db`**:
  - A read of the stored traces (`game_positions`) and the deviation rows
    for the Player and side. Scoped to the session account, as
    `game-training.ts` is.
  - No new table: gaps are computed on read.
- **`apps/web`**:
  - The repertoire page section, the builder deep link, and catalogue
    keys.

### Testing

- `game-gaps.test.ts`:
  - A gap is found.
  - A leaf is not a gap.
  - A transposition reaches the same gap.
  - Only the first gap of each game counts, and nothing after the
    Player's mistake.
  - The ranking is applied.
  - A fast-check property: every gap's position is in the graph and its
    move is not.
- A db feature test: one Player's games never leak into another's gaps.
- E2E:
  - Seed games with a known gap, check the list.
  - "Add a line" opens the builder at the position.

## Not in these slices

- Explorer coverage, soundness and autofill wait for the explorer panel
  (R-4).
- Streaks were not chosen.
