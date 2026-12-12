# Rules out of db - design

Issue: #449 (part of the #446 audit, finding 17). Owner, 2026-12-12: no
grilling needed. No behaviour changes and no ruling changes: four rules that
`packages/db` decides today get one home in `packages/domain` or
`packages/chess`; db calls them and keeps only its query guards.

## The rulings applied

- **R-153, R-155**: the group grid; a member with a forked assignment shows
  only the own-copy badge, so they do not count in the column's done tally.
- **R-133**: "Updated" goes off once the player opens the repertoire; the
  version they saw never goes down, below 0 or past the repertoire's current
  version.
- **R-274** (with R-151, R-178): a move skipped by "I know this" before R-274
  keeps its Review and counts as skipped until first graded.
- **Found-games limit** (security L1, #316): one FIDE ID search gives at most
  1,000 games and says when more were left out. No ruling sets the number;
  it is the security finding's cap, kept as is.

## Lead decisions

- Each rule becomes one pure, exported function (or constant) with unit
  tests; db imports it through the package entry point.
- What stays in db is a guard: the SQL `limit` that fetches one row past the
  cap, and the `greatest(stored, excluded)` upsert that keeps two concurrent
  "seen" writes from lowering the stored version.

## Design

### domain

- `columnTally(cells)` in `coach-view.ts`: from one group-grid column's
  cells (a cell, null or undefined), `count` is the cells held live (not
  null/undefined, view kind not `forked`) and `done` those whose status is
  done. Replaces `doneOf` in `db/src/progress/coach-progress.ts`.
- `seenVersionAfter({ stored, shown, current })` in `assignment.ts`: the
  version to store when the player has seen the page at `shown`:
  `max(stored ?? 0, 0, min(shown, current))`. Replaces the SQL
  `greatest(0, least(...))` and the update's `greatest(...)` as the rule.
  `markSeen` reads the repertoire's current version in its transaction
  (the stored one is already in the held AssignmentFacts), asks the domain,
  writes the value; the update keeps `greatest(stored, excluded)` as the
  concurrency guard.
- `FOUND_GAMES_LIMIT` and `capFoundGames(candidates)` in
  `broadcast-game.ts`: at most `FOUND_GAMES_LIMIT` games, `truncated` when
  more were given. `gamesForFideId` fetches `FOUND_GAMES_LIMIT + 1` rows
  (guard) and caps them through the domain. The FIDE search page imports
  the limit from `@mychess/domain`; db no longer exports it.

### chess

- `knownWithoutLearning({ skippedAt })` in `training/move-state.ts`, next to
  `TrackedReview.knownWithoutLearning`: a stored Review entered training by
  "I know this" when it has a skip time (R-274). Replaces the predicate in
  `db/src/training/reviews.ts`; `reviews.ts` and `snapshot.ts` import it.

### db

Calls the four; no rule of its own left in these files.

### web

`apps/web/src/app/games/opponents/page.tsx` imports `FOUND_GAMES_LIMIT` from
`@mychess/domain`; its test drops the `@mychess/db` mock.

## Testing

Unit tests for each function cover both branches and the boundaries
(limit and limit + 1 candidates; shown below 0, between, above current;
stored above, below and null; forked, null, undefined, live done and not
done cells; skip time null and set). The existing db tests
(`assignment-player`, `broadcast-search*`, group grid, `training-snapshot`,
`progress-facts`) must stay green unchanged.

## Done means

Each rule has one home in domain or chess; db keeps guards only; the full
gate passes.
