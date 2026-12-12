# Policy out of web: plan

Spec: `docs/superpowers/specs/2026-12-12-policy-out-of-web-design.md`.
Issue: #450 (#446 audit). Owner, 2026-12-12: no grilling.

Each task is test first: the failing domain unit test, then the function,
then web calls it; web tests keep the mapping only.

## Tasks

1. [x] backend-dev: `packages/domain/src/coach-status.ts` with
   `STATUS_FLAGS`, `statusFlagsOn`, `coachStatusWord`, `liveStatus`,
   `deadlineStatus` (tests: each flag over the later ones, empty,
   unstarted, under way, rounding, null status; fork, null, live; no
   deadline with done, overdue, neither; dated near, far, past, done,
   overdue). Web: `standing-headline.ts` and its test go; callers and
   `assignment-status-line.tsx` use the domain; the `liveStatus` web
   tests go.
2. [x] backend-dev: `trainsToday` in `card-order.ts` (row, null);
   `today-page.ts` filters with it.
3. [x] backend-dev: `estimatedMinutes` in `training.ts` (0, 1, 7, 8, 15);
   `server/training.ts` uses it.
4. [x] backend-dev: `FIDE_SEARCH_LIFETIME_MS`, `fideSearchExpiresAt`,
   `fideSearchExpired` in `broadcast-game.ts` (lifetime less 1 ms, at
   it, after); `fide-search-token.ts` uses them.
5. [x] backend-dev: `SHARE_COACHES_MAX` in `sharing.ts`;
   `share-input.ts` uses it.
6. [x] backend-dev: `GAMES_PAGE_SIZE`, `GAMES_PAGES_MAX`, `gamesShown` in
   `imported-game.ts`; `imported-games.ts` and `lib/routes.ts` use them.
7. [x] Full gate (`node quality/gate.mjs check`), Stryker on the new
   domain code, commit.
