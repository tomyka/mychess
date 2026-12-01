# Games section: My games and Opponents (#434)

Date: 2026-12-01. Status: draft for owner review.
Follow-ups: #435 (Lichess import), #436 (Chess.com import).

## Goal

The Opponents tab becomes Games, with two sub-tabs: **My games** (new: the
player's own games, uploaded and stored) and **Opponents** (the existing FIDE
ID search, moved). This slice delivers storage, PGN file upload and paste, the
list and an in-app viewer. It does not deliver account imports, Deviation,
Lapses, goals or coach visibility.

## Decisions (from the brainstorm, 2026-12-01)

1. Sources overall: PGN file, pasted PGN, Lichess, Chess.com. This slice: the
   first two. All sources produce one kind, the **Imported game**
   (docs/CONTEXT.md), with a `source` label.
2. Use in this slice: list and review on the in-app board only.
3. Imported games are private to the player in this slice. R-39 and R-48
   (coach sees them, per-game hide) ship with the Deviation slice. No access
   rule changes now.
4. Layout: a `Games` tab with a two-way switch. My games at `/games`,
   Opponents at `/games/opponents`; `/fide` redirects permanently there.
5. Player side: chosen on upload (Auto, White, Black), correctable later.
   Auto matches the account's display name and linked-account handles against
   the White and Black headers, case-insensitively. A game Auto cannot place
   is refused with `game.sideUnknown` and listed in the upload summary; it is
   not stored.
6. Cap: 5,000 stored games per player (delegated to the lead by the owner,
   2026-12-01; the owner may change it). An upload that would cross it stores
   the games that fit, in file order, and lists the rest as
   `games.limitReached`.
7. Storage: the raw PGN of each game plus extracted columns (not a parsed
   move graph), so Deviation can be computed later without a migration.

## Navigation

- `TabId` `opponents` becomes `games`; `nav-tabs.ts` maps it to
  `ROUTES.games` (`/games`). Settings' `?from=` accepts `games`.
- `apps/web/src/app/fide` moves to `apps/web/src/app/games/opponents`
  unchanged apart from the sub-tab switch above it. `ROUTES.fideSearch`
  becomes `ROUTES.opponents`. `next.config.ts` redirects `/fide` to
  `/games/opponents` permanently.
- Catalogue keys, `nav-icons.tsx`, the e2e `nav` helper and docs that name
  the Opponents tab (docs/design/*, R-218 wording) follow. Owner rulings are
  not edited; a new ruling notes the rename.

## Chess package

- `readGames(text)` (built as planned under the name `splitPgnGames`): one
  entry per game with its own PGN text, headers and main-line SAN moves.
  Reuses `chunks` (extracted from the repertoire import), `tokenize`,
  `splitGames` and `replay`; enforces `PGN_LIMITS` (2 MB, 200 games). A
  failing game goes to `skipped` with a reason (`GameSkipped`), in the shape
  the repertoire importer uses; a game with a `FEN` other than the standard
  start is skipped as `game.customStart` (the viewer assumes the standard
  start).
- `gameFingerprint(game)`: a canonical string of the folded players, the
  date as written and the main line. Comments, clock tags and every other
  tag are ignored. The db package hashes it (sha256) because the chess
  package may not import node builtins.
- `gamePositions(moves)`: the start position and one position per move, with
  the move's squares and whether the side to move is in check, for the
  viewer.

## Domain package

- `ImportedGame` value and zod schema: `source` (`pgn`, `lichess`,
  `chesscom`), nullable `sourceGameId`, players, result, date, event, ECO,
  opening, `side`. Text fields use the broadcast rules (single line, capped,
  no control or bidi characters). Issue messages are catalogue keys.
- `intakeGames({ games, side, names })` is the one intake module: for every
  game read it resolves the side (a chosen side, or `auto` from the names
  through chess's `sideFromNames`; neither or both matching is refused as
  `game.sideUnknown`), validates the stored fields and builds the
  fingerprint, and returns the games ready to store (`GameToStore`: game
  number, players, value and fingerprint together) and the refused ones
  (`GameNotStored`: number, players, reason). `notStoredGames` assembles the
  summary's not-stored list. The domain builds no display text: a game
  `readGames` skipped has no players (`players` is null) and the catalogue
  words the line.
- `roomLeft(stored)` is what is left under the cap (5,000); the repository
  stores games in order until it is used up (a duplicate takes no room) and
  the rest are reported as `games.limitReached`.
- A stored game's PGN is at most 64 KiB (`GAME_PGN_MAX_BYTES`), else
  `game.tooLong`, so the cap bounds storage. The opening is the game's
  `Opening` and `ECO` tags when it has them, else the opening table's name
  for its moves.
- Outcome-from-a-side tables and the control-character text rule move from
  `broadcast-game.ts` into a shared module so both game kinds use one
  definition.

## DB package

Table `imported_game`:

| Column | Type / note |
| --- | --- |
| `id` | uuid |
| `player_id` | account, on delete cascade |
| `source` | `pgn`, `lichess`, `chesscom` |
| `source_game_id` | nullable text |
| `content_hash` | text |
| `pgn` | the game's own PGN |
| `white`, `black` | text |
| `result` | `1-0`, `0-1`, `1/2-1/2`, `*` |
| `played_on` | date, nullable |
| `event` | text |
| `eco`, `opening` | nullable text |
| `side` | `white`, `black` |
| `created_at` | timestamptz, UTC |

Constraints: unique `(player_id, content_hash)`; partial unique
`(player_id, source, source_game_id)` where the id is not null; checks on
result, side and text length. Index `(player_id, played_on desc)`. The
migration is generated from the Drizzle schema and reviewed.

Repository: `addImportedGames` (cap check, dedup and insert in one
transaction under a lock on the account row; returns added, duplicates and
the game numbers the cap left out), `listImportedGames` (paged, filtered by
side and result), `getImportedGame` (by id, scoped to the player),
`setImportedGameSide`, `deleteImportedGame`, `countImportedGames`. Every
query filters on the session player (Q26).

## Upload flow

- Page `/games/import`, from "Add games" on My games. A PGN file or pasted
  text (one of the two, as in the repertoire import), a side choice (Auto
  default), one "Add games" button. The browser rejects over 2 MB before
  sending; the file and paste step is shared with the repertoire import
  rather than copied.
- Server action: `requireOnboarded()`, zod-parse `{ text, side }`, call the
  use case `addGames(account, input, now, names)`. No rules in the action.
  The player is always the session account.
- Use case: parse, rate limit, `readGames`, `intakeGames`,
  `addImportedGames`, `notStoredGames`.
- Summary on the same page: added, already stored (skipped), and a list of
  games not stored with number, "White vs Black" and a translated reason
  (illegal move, no moves, `game.sideUnknown`, `games.limitReached`, the
  `pgn.*` limits); slots left; buttons "View my games" and "Add more".
- Refusals are values; all text through the catalogue (English).

## My games list (`/games`)

- Newest first, 25 per page with "Show more"; not grouped by family.
- Row: date and event; opponent with a Won/Drew/Lost badge from the player's
  side; side swatch; opening. The row opens the game.
- Filters in the URL (side: All, White, Black; result: All, Won, Drew,
  Lost), each parsed by a reader beside its link builder in `routes.ts`.
- Empty state explains the section and offers "Add games".

## Game page (`/games/[id]`)

- Board oriented to the player's side (shared `Board`), first, previous,
  next, last and arrow keys; a move list where a click jumps to the move
  (built from the repertoire view's move-list pieces).
- Header: players, result, date, event, opening.
- Actions: "Flip my side" (`setSide`), "Delete" with confirmation.
- Loaded by id scoped to the session player; another player's id is a 404.
- Replay uses the existing `replay`; no new chess logic. Opponents games
  still link out to Lichess; this viewer is for My games only.

## Out of scope

Deviation, Lapses, results goals, coach visibility and hide, Lichess and
Chess.com import, editing PGN text, opening-family grouping of My games,
searching inside stored games.

## Testing

- Chess and domain: unit tests; a fast-check property that the fingerprint
  ignores comments and tags; `intakeGames`, `notStoredGames` and `roomLeft`
  table tests.
- DB (Testcontainers): dedup, the cap under concurrent uploads, player
  scoping, cascade on account deletion, filter and paging.
- Web: component tests for the form, summary, filters and viewer; the
  action's auth and parsing; the redirect and the tab map.
- E2E: upload, list, open and step through a game, flip side, delete, and
  `/fide` redirecting. Persona walk (u1400) at the end.
- Gate: `node quality/gate.mjs check`; new test files run by a vitest
  project.

## Open for the owner

- The 5,000-game cap (decision 6), the 64 KiB per-game cap and refusing
  custom-start games: all set by the lead and recorded in R-283.
- Status: built and recorded as R-283 (the rename ruling the spec proposed).
