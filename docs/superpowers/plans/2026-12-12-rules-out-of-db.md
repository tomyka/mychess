# Rules out of db: plan

Spec: `docs/superpowers/specs/2026-12-12-rules-out-of-db-design.md`.
Issue: #449 (#446 audit, finding 17). Owner, 2026-12-12: no grilling.

Each task is test first: the failing unit test, then the function, then db
calls it and its existing tests stay green unchanged.

## Tasks

1. [x] backend-dev: `columnTally` in `packages/domain/src/coach-view.ts`
   (tests: empty column, null and undefined cells, forked cell, live done
   and not done). `groupGrid` uses it; `doneOf` goes.
2. [x] backend-dev: `seenVersionAfter` in
   `packages/domain/src/assignment.ts` (tests: shown below 0, within,
   above current; stored null, below, above). `markSeen` reads the current
   version, writes the domain's value, keeps the `greatest` upsert guard.
3. [x] chess-dev (assigned to backend-dev by the lead): `knownWithoutLearning`
   in `packages/chess/src/training/move-state.ts` (tests: skip time null and
   set). `reviews.ts` and `snapshot.ts` import it from `@mychess/chess`.
4. [x] backend-dev: `FOUND_GAMES_LIMIT` and `capFoundGames` in
   `packages/domain/src/broadcast-game.ts` (tests: limit, limit + 1, none).
   `gamesForFideId` uses them; db stops exporting the limit; the FIDE page
   (web, by the lead's brief) imports it from `@mychess/domain`.
5. [x] Full gate (`node quality/gate.mjs check`), mutation on the changed
   domain and chess files, commit.
