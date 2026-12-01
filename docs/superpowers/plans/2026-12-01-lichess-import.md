# Import My Games from Lichess Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A player with a linked Lichess account presses "Import from Lichess" on My games and their rated standard games (no bullet) arrive as Imported games, new ones only on later presses.

**Architecture:** A Lichess user-games client in `packages/integrations` (ndjson, zod-parsed, capped); a domain intake for Lichess games that reuses the field validation of the upload intake; a `game_sync` cursor table and a db write that stores games and moves the cursor in one transaction; a web use case and button reusing the upload summary. Spec: `docs/superpowers/specs/2026-12-01-lichess-import-design.md`. Issue: #435. Builds on #434 (`docs/superpowers/plans/2026-12-01-games-section.md`).

**Tech Stack:** TypeScript, zod, Drizzle + Postgres (Testcontainers), Next.js, next-intl, vitest, Playwright.

**Conventions (CLAUDE.md, and lessons from #434):** test first; refusals are values; zod messages are message-catalogue keys; no user-visible string in code; no `any`, no `!`, no suppression comments; functions small (complexity <= 10, max 4 params); never edit gate config. Source files are edited with the Edit/Write tools (a hook blocks shell edits). Every task's verification includes `node quality/gate.mjs check --static` (format, lint, STRICT typecheck, knip dead code, dependency-cruiser; package-level `tsc` misses what it catches), the changed packages' tests, and the web typecheck (`cd apps/web && npx tsc --noEmit -p . 2>&1 | grep -E "^(src|e2e|test)/"`, expect nothing). Another Claude session may share the checkout: stage by explicit path, never touch or revert its files, check `git diff` on shared files (en.json, routes.ts, index.ts) before adding them. The lead commits; commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; push to `origin main` after each task.

---

## File Structure

**Create**
- `packages/integrations/src/lichess-user-games.ts` (+ `.test.ts`, `lichess-user-games.contract.test.ts`, fixtures under `src/fixtures/`)
- `packages/domain/src/lichess-games.ts` (+ `.test.ts`)
- `packages/db/src/schema/game-sync.ts`, a generated migration `packages/db/migrations/0029_*.sql` (+ meta), `packages/db/src/game-sync.ts`, `packages/db/test/game-sync.test.ts`
- `apps/web/src/server/lichess-games.ts` (+ `.test.ts`)
- `apps/web/src/app/games/import-lichess.tsx` (button + result), `apps/web/src/app/games/import-lichess-actions.ts` (+ tests)
- `apps/web/e2e/games-lichess.spec.ts` (+ a fake Lichess games endpoint in `apps/web/e2e/support/`)

**Modify** `packages/integrations/src/index.ts`; `packages/domain/src/game-intake.ts` (share the per-game validation), `packages/domain/src/rate-limit.ts`, `packages/domain/src/index.ts`; `packages/db/src/schema/index.ts`, `packages/db/src/imported-games.ts` (the cursor in the same transaction), `packages/db/src/account-export.ts`, `packages/db/src/index.ts`; `apps/web` env, My games page and header, game page, `en.json`; `docs/CONTEXT.md`, `docs/owner-rulings.md`.

---

### Task 1: Integrations - the Lichess user-games client

**Files:** Create `packages/integrations/src/lichess-user-games.ts`, `lichess-user-games.test.ts`, `lichess-user-games.contract.test.ts`, fixtures; modify `index.ts`.

Read first: `src/http.ts` (`Fetch`, `get`, `readBody`, `cappedBytes`, `discard`, `USER_AGENT`), `src/lichess-fide-player.ts` (the style: refusals as catalogue keys, error text never holds the id or URL), `src/lichess.contract.test.ts`, `src/capped-lines.ts` (an ndjson/line reader may already exist: reuse it).

Interface (adjust names to fit the real helpers, keep it this small):

```ts
export interface LichessGame {
  readonly id: string;          // Lichess game id, 8 chars
  readonly createdAt: number;   // ms since epoch
  readonly pgn: string;
  readonly whiteId: string | null;  // lower-case Lichess user id; null for an AI or anonymous side
  readonly blackId: string | null;
  readonly variant: string;     // 'standard' for standard chess
  readonly perf: string;        // 'blitz', 'rapid', ...
  readonly rated: boolean;
}
export interface LichessGamesRefusal { readonly reason: 'lichess.unavailable' | 'lichess.userNotFound' }
export interface LichessGamesResult { readonly games: readonly LichessGame[]; readonly dropped: number }
export function lichessUserGames(request: {
  fetch: Fetch; id: string; since: number | null; max: number; signal: AbortSignal;
}): Promise<Result<LichessGamesResult, LichessGamesRefusal>>;
```

- Request: `GET https://lichess.org/api/games/user/{id}` with `Accept: application/x-ndjson` and the query `rated=true&perfType=blitz,rapid,classical&max={max}&sort=dateDesc&pgnInJson=true&opening=true&tags=true&clocks=false&evals=false` plus `since={since}` when given. `id` must match `^[a-z0-9][a-z0-9_-]{0,29}$` (throws `RangeError` otherwise, like the FIDE client: callers pass a parsed id). Bullet, ultraBullet and correspondence are never requested (owner, 2026-12-01: the cursor is a game's start time).
- Parse each ndjson line with zod (`id`, `createdAt`, `rated`, `variant`, `perf`, `players.white.user.id` optional, `players.black.user.id` optional, `pgn`); a line that does not parse is counted in `dropped` and never trusted. Byte cap 10 MB (`TooLargeError` becomes `lichess.unavailable`), time comes from the caller's `signal`.
- 404 -> `lichess.userNotFound`; any other non-2xx, a network error, an abort or a redirect -> `lichess.unavailable`. No error text or refusal holds the username.

- [ ] **Step 1: Failing tests** `lichess-user-games.test.ts` with recorded fixtures (create `src/fixtures/lichess-user-games.ndjson`: three realistic games, one with an AI opponent (no `user`), one line that is invalid JSON, plus a variant game): the request URL and headers (assert the exact query, `since` present/absent, the User-Agent), games parsed in order with ids lower-cased, the AI side as `null`, the bad line counted in `dropped`, 404 -> `lichess.userNotFound`, 429 and 503 -> `lichess.unavailable`, a redirect -> `lichess.unavailable`, a body over the cap -> `lichess.unavailable`, an aborted signal -> `lichess.unavailable`, an invalid id throws `RangeError`, and that no refusal/error message contains the id.
- [ ] **Step 2:** run (`cd packages/integrations && npx vitest run src/lichess-user-games.test.ts`), expect FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** the contract test in the style of `lichess.contract.test.ts` (it is probably skipped unless an env flag is set: copy exactly how); it fetches the public games of a well-known account with `max=2` and checks the answer parses with the client.
- [ ] **Step 5:** export `lichessUserGames` and its types from `src/index.ts`; run the static gate, the package tests and `tsc`; commit `feat(integrations): Lichess user games client (#435)`.

---

### Task 2: Domain - Lichess intake, import window, rate limit

**Files:** Create `packages/domain/src/lichess-games.ts` and `.test.ts`; modify `game-intake.ts`, `rate-limit.ts`, `index.ts`.

Read first: `game-intake.ts` (`take`, `valueOf`, `intakeGames`, `notStoredGames`, `GameToStore`), `imported-game.ts` (the schema already allows `source` `lichess` and a `sourceGameId` of 1 to 64 characters), `game-fields.ts`.

- `valueOf(game, side)` currently hardcodes `source: 'pgn', sourceGameId: null`. Make the source part of its input (`{ source, sourceGameId }`), keep `intakeGames` behaviour identical, and export the shared function the Lichess intake uses (not from the package index unless needed).
- Lichess intake, in `lichess-games.ts`. The domain may not import the integrations package, so the input is a structural type:

```ts
export interface LichessGameInput {
  readonly id: string; readonly pgn: string; readonly createdAt: number;
  readonly whiteId: string | null; readonly blackId: string | null;
  readonly variant: string; readonly perf: string; readonly rated: boolean;
}
export function lichessGamesToImport(games: readonly LichessGameInput[]): { keep: readonly LichessGameInput[]; ignored: number };
export function intakeLichessGames(request: { games: readonly LichessGameInput[]; username: string }): GameIntake;
export const LICHESS_FIRST_IMPORT = 200;
export const LICHESS_LATER_IMPORT = 1000;
export function lichessImportWindow(cursor: number | null): { since: number | null; max: number };
export function lichessLimitHit(fetched: number, max: number): boolean;
```

  - `lichessGamesToImport` drops what the import never wants: not rated, `variant` not `standard`, `perf` not one of `blitz`, `rapid`, `classical` (an allow-list; counted in `ignored`, not listed as not stored).
  - `intakeLichessGames` numbers games by their position in the list (1-based, in the order given), reads each PGN with the chess package's `readGames` (a skip becomes a `GameNotStored` like uploads; a PGN that yields no game is `pgn.unreadable`), takes the side from `whiteId`/`blackId` against `username` (neither or both -> `game.sideUnknown`), and builds the stored value with source `lichess` and `sourceGameId` = the Lichess id, then fingerprint and players as uploads do. It returns the same `GameIntake` shape.
  - `lichessImportWindow(null)` -> `{ since: null, max: 200 }`; `lichessImportWindow(c)` -> `{ since: c + 1, max: 1000 }`. `lichessLimitHit(fetched, max)` is `fetched >= max`.
- Rate limit: `LICHESS_IMPORT_RATE_LIMIT = { windowMs: 60_000, max: 1, reason: 'games.tooManyImports' }` and `lichessImportRateKey(accountId)` = `lichess-import:${accountId}` in `rate-limit.ts` (+ tests).

- [ ] **Step 1: Failing tests** `lichess-games.test.ts` (table style, real chess code, no mocks): side by id for white and for black; neither id matches and both match -> `game.sideUnknown`; a variant, an unrated game, a bullet game and an ultraBullet game are ignored and counted; a game whose PGN has an illegal move is listed with the chess reason; `source` is `lichess` and `sourceGameId` the id; game numbers follow the list order; invalid fields -> `game.invalid` as for uploads; `lichessImportWindow` and `lichessLimitHit` cases; the rate-limit test in `rate-limit.test.ts`. Also keep the existing `game-intake.test.ts` passing unchanged.
- [ ] **Step 2:** run, FAIL. **Step 3:** implement (refactor `valueOf`, add the module, export from `index.ts`). **Step 4:** `cd packages/domain && npx vitest run`, static gate, web `tsc` grep. **Step 5:** commit `feat(domain): Lichess game intake, import window and rate limit (#435)`.

---

### Task 3: DB - the `game_sync` cursor

**Files:** Create `packages/db/src/schema/game-sync.ts`, `packages/db/src/game-sync.ts`, `packages/db/test/game-sync.test.ts`, the generated migration; modify `schema/index.ts`, `imported-games.ts`, `account-export.ts`, `index.ts`.

Read first: `schema/imported-games.ts`, `imported-games.ts` (`addImportedGames`, the account row lock), `account-export.ts`, `test/imported-games.test.ts` (the real `useTestDatabase()` helper API).

- Table `game_sync`: `player_account_id` text (account, `onDelete cascade`), `source` text enum `GAME_SOURCES`, `last_game_at` timestamptz (UTC), `updated_at` timestamptz; primary key `(player_account_id, source)`; check `source in (...)` via `oneOf`. Generate the migration with `pnpm db:generate` (do not hand-edit it) and review the SQL.
- `readGameSync(db, playerId, source): Promise<Date | null>` and `advanceGameSync(db, playerId, source, lastGameAt, now)`: an upsert that never moves the cursor back (`greatest`), scoped to the player.
- `addImportedGames` gains an optional `cursor: { source, lastGameAt } | null` option (an options object, max 4 params); when given, the cursor advances inside the same transaction, after the lock, whether or not any game was new (a press that finds only games already stored still moves the cursor). A failed insert rolls both back.
- The account export gains `gameSync: { source, lastGameAt }[]` (no ids); deleting the account removes the rows (cascade).

- [ ] **Step 1: Failing tests** `game-sync.test.ts` (Testcontainers, Docker is running): read of no row is null; advance then read; a second advance with an earlier time does not move it back; two players' cursors are separate; `addImportedGames` with a cursor stores games and moves the cursor together; a forced failure inside the transaction (an invalid row) leaves the cursor unchanged; an account delete removes the row; the account export lists it. Keep `imported-games.test.ts` passing.
- [ ] **Step 2:** run, FAIL. **Step 3:** schema, migration, functions. **Step 4:** `cd packages/db && npx vitest run test/game-sync.test.ts test/imported-games.test.ts test/accounts.test.ts test/schema.test.ts`, static gate. **Step 5:** commit `feat(db): game_sync cursor, moved with the games it covers (#435)`.

---

### Task 4: Web - the import use case and action

**Files:** Create `apps/web/src/server/lichess-games.ts` and `.test.ts`, `apps/web/src/app/games/import-lichess-actions.ts` and `.test.ts`; modify env and wiring as needed.

Read first: `apps/web/src/server/imported-games.ts` (`addGames` flow, `GameNotStored`/summary types, `slotsLeft`), `provider-links.ts` (`lichessUsername()`), how an existing server module gets `fetch` and an abort signal for an outbound call (`fide-services.ts`, `lichess-broadcasts.ts`), `server/env.ts` and `.env.example`.

`importFromLichess(account, now)`:
1. Rate limit with `countRateLimited(getDb(), lichessImportRateKey(account.id), LICHESS_IMPORT_RATE_LIMIT, now)`.
2. `lichessUsername()` null -> refusal `lichess.notLinked`.
3. `readGameSync(db, account.id, 'lichess')` -> `lichessImportWindow`.
4. `lichessUserGames({ fetch, id: username, since, max, signal })` with a 90 s timeout; a refusal passes through (nothing written, cursor untouched).
5. `lichessGamesToImport`, `intakeLichessGames`, then `addImportedGames(db, account.id, ready, now, { cursor: { source: 'lichess', lastGameAt: newest createdAt among ALL fetched games, including ignored ones } })` (no games fetched: no cursor change).
6. Summary = the upload summary (`added`, `duplicates`, `notStored` via `notStoredGames`, `slotsLeft`) plus `fetched`, `ignored` and `atLimit` (`lichessLimitHit(fetched, max)`).
The Lichess base URL comes from an env value defaulting to `https://lichess.org` so the e2e can point it at a fake (add it to the env schema and `.env.example`; follow how the broadcast base URL is configured, if it is).
`importFromLichessAction()` in the action file: `requireOnboarded()` then the use case; no rules in the action.

- [ ] **Step 1: Failing tests**, mocking only `@mychess/db`, `./db`, the integrations client and `lichessUsername` (use the real domain and chess code): not linked; rate limited (nothing fetched); first press asks for `{ since: null, max: 200 }` and later presses `{ since: cursor + 1, max: 1000 }`; a client refusal passes through and the cursor option is never passed; the newest `createdAt` of all fetched games (ignored ones included) becomes the cursor; ignored bullet games are counted not listed; `atLimit`; the summary maps cap-left-out games to `games.limitReached`; the action passes the account and returns the outcome (signed-out redirect surfaces).
- [ ] **Step 2:** run, FAIL. **Step 3:** implement. **Step 4:** the web unit tests for the new files plus `src/server/imported-games.test.ts`, static gate, web `tsc` grep. **Step 5:** commit `feat(web): import games from Lichess use case and action (#435)`.

---

### Task 5: Web - the button, the summary and "Open on Lichess"

**Files:** Create `apps/web/src/app/games/import-lichess.tsx` and `.test.tsx`; modify the My games page/header, the game page and its test, `en.json`.

Read first: `apps/web/src/app/games/page.tsx`, `games-header.tsx`, `games-list.tsx` (empty state), `import/import-summary.tsx` and `import/use-add-games.ts` (reuse the summary component; extend it for `ignored`/`atLimit` only if needed), `[id]/page.tsx`, `apps/web/src/server/provider-links.ts`, the Settings page's link to connect providers (`ROUTES.settings`, `myCoaches`-style paths).

- My games shows "Import from Lichess" when Lichess is linked (the page reads `lichessUsername()` !== null on the server and passes a boolean), and a link to Settings ("Connect Lichess") when it is not. Pressing the button calls `importFromLichessAction` in a transition and shows the result with the shared `ImportSummary` plus a note when `atLimit` (Lichess returns newest first, so: "Imported the newest {count} games. Older ones were not fetched.") and a line for `ignored` ("{count} games of another kind (bullet, correspondence, casual or variant) were left out."). A refusal shows its catalogue message (`lichess.unavailable`, `lichess.userNotFound`, `lichess.notLinked`, `games.tooManyImports`). Button disabled while pending; the list refreshes (`router.refresh()`) on success.
- Game page: for a game with `source` `lichess` and a `sourceGameId`, an "Open on Lichess" link to `https://lichess.org/{id}`, opened in a new tab with `rel="noopener noreferrer"` and the sr-only "opens in a new tab" text the Opponents list uses; only if `https://lichess.org/{id}` matches `LICHESS_GAME_URL` from `@mychess/domain`. This needs the use case's `GameView` to carry `source` and `sourceGameId` (it has `source`; add `sourceGameId` to the db `StoredGame`/`getImportedGame` select).
- Catalogue (English only, no unused keys): `games.importLichess.{button,pending,connect,noteLimit,noteIgnored}`, `lichess.{unavailable,userNotFound,notLinked}`, `games.tooManyImports`, `games.game.openOnLichess`.

- [ ] **Step 1: Failing tests:** button shown/hidden by link state; pending state; success renders the summary and notes and refreshes; each refusal message; the game page shows the Lichess link only for a Lichess game with a valid id and hides it for uploads; the db returns `sourceGameId`.
- [ ] **Step 2:** run, FAIL. **Step 3:** implement. **Step 4:** `cd apps/web && npx vitest run --config vitest.component.config.ts src/app/games src/server` (whole web suite if it finishes in a few minutes), `cd packages/db && npx vitest run test/imported-games.test.ts`, static gate, web `tsc` grep. **Step 5:** commit `feat(web): Import from Lichess button and Open on Lichess link (#435)`.

---

### Task 6: E2E against a fake Lichess

**Files:** Create `apps/web/e2e/games-lichess.spec.ts` and a fake games endpoint under `apps/web/e2e/support/`.

Read first: how `apps/web/e2e/support/broadcast-api-fixture.ts` fakes Lichess for the broadcast specs and how the e2e stack passes base URLs (`playwright.config.ts`, do not edit it); `games.spec.ts` and `support/games-page.ts` from #434; how an e2e signs in and links a provider (a linked Lichess account must exist for the test account: check `support/` for a Lichess link helper, else insert the `provider_accounts` row through the db the way other specs seed data; no production data).

Journey: not linked -> My games offers "Connect Lichess"; linked account (id `e2erokas`) -> press Import -> first press imports the newest games the fake serves (blitz, rapid; bullet and a Chess960 game in the fake are not imported), summary counts correct; the fake then serves two newer games -> second press imports only those two (assert the fake saw `since` = the cursor + 1); delete one game on its page, press again -> it does not come back; the game page of an imported game shows "Open on Lichess"; the fake failing with 503 -> the refusal message and nothing changes; pressing twice within a minute -> `games.tooManyImports`. Clean up everything the test created (games, the provider row, the account, the cursor).

- [ ] **Step 1:** write the fake and the spec; **Step 2:** run the three specs plus `games.spec.ts` against a local stack you start yourself on separate ports with your own containers (as in #434: Postgres and Mailpit containers, `E2E_PORT`, `E2E_OUTPUT_DIR`), stopping everything afterwards; if the stack cannot be started, say so and never claim a pass; **Step 3:** `tsc` grep for `e2e/`, static gate; **Step 4:** commit `test(e2e): import games from Lichess (#435)`.

---

### Task 7: Docs, gate, review, close

- [ ] **Step 1:** `docs/CONTEXT.md` (Imported game: also from a linked Lichess account, rated standard blitz, rapid and classical games only), `docs/owner-rulings.md` new ruling R-284 (#435, date): the Lichess import is a button; first press the newest 200 rated standard games, later presses the games newer than the last import up to 1,000; bullet, ultraBullet and correspondence, casual games and variants are ignored; a deleted game does not return; public games only. Run `packages/db/test/owner-rulings.test.ts`.
- [ ] **Step 2:** update the spec if names changed during the build.
- [ ] **Step 3:** `node quality/gate.mjs check --static` and check CI on the pushed commits (`gh run list`; the static gate on main was red from another session's `sw.js` at the end of #434: say whose failure it is if it still is).
- [ ] **Step 4 (global CLAUDE.md):** run `mp-code-review` on the feature's commits, fix real findings; then `improve-codebase-architecture` on the new files, implement every Strong or Worth exploring candidate (skip Speculative), then `mp-code-review` again.
- [ ] **Step 5:** close #435 with a comment citing the commit range and CI result; save any new lesson to memory.

## Self-review against the spec

Decisions 1 to 7 map to Tasks 4 and 5 (button), 2 (windows 200/1,000), 2 and 1 (rated standard, no bullet), 4 (linked id only, no token), 3 (cursor table), 2 (private games). Integrations, domain, db, web, UI, e2e and docs sections each have a task. Types are consistent across tasks: `LichessGame` (Task 1) is structurally `LichessGameInput` (Task 2); `GameIntake`/`GameToStore` are the #434 shapes; the db cursor option (Task 3) is what Task 4 passes; `sourceGameId` flows db (Task 5) to `GameView` to the game page.
