# Games: import my games from a linked Lichess account (#435)

Date: 2026-12-01. Status: draft for owner review. Follows #434 (My games).
Chess.com is the sibling slice (#436).

## Goal

A player with a linked Lichess account presses "Import from Lichess" on My
games and their rated standard games arrive as Imported games (source
`lichess`), next to the uploaded ones. This slice adds the importer and its
button; it adds no background sync, no coach visibility and no Deviation.

## Decisions (brainstorm, 2026-12-01)

1. Trigger: a button on My games. No scheduled job (a background sync is a
   later slice on the same importer).
2. First press (no cursor): the newest 200 rated standard games (bullet
   excluded, see 3). Later
   presses: every game newer than the last import, up to 1,000 per press;
   when the limit is hit the summary says only the newest were imported.
3. Games: rated, standard chess, perf types blitz, rapid and classical only
   (owner, 2026-12-01). Bullet and ultraBullet are not imported, and neither
   is correspondence: a game's start time is the cursor, so a long game that
   ends after a later press would be missed. Casual games and variants
   (including Chess960) are not asked for. The request asks for the three
   perfs (`perfType`) from the domain's `LICHESS_IMPORTED_PERFS`, which the
   domain's decision also filters by: a game that still arrives with another perf, a variant or from a custom
   position is skipped (not stored, not listed: they were never asked for).
4. The account is the one linked through Lichess OAuth (R-26, R-68): its
   Lichess id is the stored provider account id (the username in lower
   case). Nobody else's account is ever fetched (R-191).
5. Public games only: `GET https://lichess.org/api/games/user/{id}` needs no
   token, so no new OAuth scope and no stored token (R-199's server token is
   for broadcasts and is not used here).
6. A cursor, not the stored rows, says what is new, so a game the player
   deleted does not come back.
7. Games are private to the player, as all Imported games are until the
   Deviation slice (R-283).

## Integrations package

`packages/integrations/src/lichess-user-games.ts`: `lichessUserGames({ id,
since, max, perfTypes, fetch, signal })` returns a `Result` of the games, newest
first, each as `{ id, createdAt (ms), pgn, whiteId, blackId, variant }`, or a
refusal (`lichess.unavailable` for a network error, a timeout, a 429 or a
5xx; `lichess.userNotFound` for a 404).
- Request: `Accept: application/x-ndjson`, query `rated=true`,
  `perfType` from the given `perfTypes` (lower-case words, at least one,
  else RangeError; no default in the client), `max`, `since` (ms, when given), `sort=dateDesc`, `pgnInJson=true`,
  `opening=true`, `tags=true`, `clocks=false`, `evals=false`.
- Every line is parsed with zod; a line that does not parse is dropped and
  counted, never trusted. The stream is read with a byte cap (10 MB) and a
  time cap (90 s), and the User-Agent names the app only (no personal
  contact details).
- Fixtures: recorded ndjson in `packages/integrations/src/fixtures`; a
  contract test in the style of `lichess.contract.test.ts`.

## Domain package

- The intake inside `decideLichessBatch` (private to `lichess-games.ts`): for
  each fetched game it reads the PGN with the chess package's reader (`readGames`), takes the
  player's side from `whiteId` or `blackId` against the username (neither
  matching skips the game as `game.sideUnknown`; it should not happen), sets
  `source` `lichess` and `sourceGameId` to the Lichess id, and validates the
  stored fields as for uploads. It returns the same `GameToStore` and
  `GameNotStored` shapes as `intakeGames`, so the db write, the cap and the
  summary are shared. The shared parts of `intakeGames` (field validation,
  fingerprint, opening) are one function both use.
- `lichessImportWindow(cursor)`: the rule for a press: no cursor means
  `{ max: 200 }`; a cursor means `{ since: cursor + 1 ms, max: 1000 }`.
- `decideLichessBatch({ games, dropped, username, window })`: one decision
  for a fetched batch. It keeps the wanted games (rated, standard, a perf in
  `LICHESS_IMPORTED_PERFS`: blitz, rapid, classical, the one owner of that
  list), runs that intake on them, counts the ignored, and returns
  `{ ready, refused, ignored, cursor, atLimit }`: `cursor` is the newest
  creation time of ALL the games fetched, the ignored included, and null
  when nothing was fetched (leave the cursor alone). `cursorMayAdvance(leftOut)`
  (source-free): the cursor moves only when no game ready to store was left
  out for lack of room.
- `lichessGameAddress(id)`: `https://lichess.org/{id}`, only when it matches
  `LICHESS_GAME_URL`.
- A game is "at the limit" when the number of lines Lichess sent (games
  parsed plus lines dropped) reaches `max`.

## DB package

- Table `game_sync`: `player_account_id` (account, cascade), `source`
  (`lichess`; `chesscom` follows), `last_game_at` (timestamptz, the
  creation time of the newest game imported), `updated_at`; primary key
  `(player_account_id, source)`; check on `source`. Migration generated and
  reviewed.
- `readGameSync(db, playerId, source)` and `advanceGameSync(db, playerId,
  source, lastGameAt, now)` (upsert, never moves the cursor back), both
  scoped to the player. The cursor moves in the same transaction as the
  games are stored, and does not move when the 5,000 cap left a fetched game
  out (the cursor does not pass games the cap left out), so those games are
  fetched again on a later press, after the player made room; games already
  stored then show as already stored.
- Added to the account export and removed with the account.

## Web

- Use case `importFromLichess(account, now)` in
  `apps/web/src/server/lichess-games.ts`: rate limit (one import a minute per
  account, `games.tooManyImports`), read the linked Lichess id through
  `lichessUsername()` (not linked: `lichess.notLinked`), read the cursor,
  `lichessImportWindow`, fetch (passing `LICHESS_IMPORTED_PERFS` as the
  client's `perfTypes`), `decideLichessBatch`, `addImportedGamesWithCursor`
  (with the cursor when it is not null, only when the fetch succeeded), build the summary with `notStoredGames` and the shared
  `slotsLeft`. A failed fetch changes nothing, the cursor included. The
  summary type is the one uploads use, plus `atLimit` and `fetched`.
- Server action `importFromLichessAction()`: `requireOnboarded()`, call the
  use case, no rules in the action.
- UI: My games shows "Import from Lichess" when Lichess is linked, a link to
  Settings ("Connect Lichess") when it is not; pressing it runs the action
  and shows the same summary as the upload flow (added, already stored,
  not stored with reasons, slots left) plus a note when the limit was hit.
  The button is disabled while pending.
- The game page shows "Open on Lichess" for a `lichess` game, a link built
  from the game id and checked against the domain's Lichess URL rule
  (`LICHESS_GAME_URL`), opened in a new tab as the Opponents list does.
- All text through the catalogue (English only).

## Out of scope

Background sync, Chess.com (#436), importing someone else's games, casual or
variant games, game analysis or clocks, a token-based import of private games,
coach visibility and Deviation.

## Testing

- Integrations: unit tests on fixtures (ndjson parse, dropped bad lines,
  404, 429, 5xx, timeout, byte cap, request parameters) and a contract test.
- Domain: table tests for `decideLichessBatch` (allow-list, side by id,
  neither id, numbering, invalid fields, cursor target, atLimit) and
  `lichessImportWindow`.
- DB (Testcontainers): the cursor (read, advance, never back, player scoping,
  cascade), and that games and cursor commit together.
- Web: the use case with the client and db mocked at their seams (not
  linked, rate limit, window, failure leaves the cursor, limit note) and the
  button states; one e2e journey against a fake Lichess endpoint (first
  press, second press gets only new games, a deleted game does not return,
  not linked state).
- Gate: `node quality/gate.mjs check --static` and the package tests.

## Open for the owner

- The 200 and 1,000 batch sizes and the one-import-a-minute limit are the
  lead's defaults; they are constants and cheap to change.
