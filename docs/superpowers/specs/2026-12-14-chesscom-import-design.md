# Games: link a Chess.com account and import its games (#436)

Date: 2026-12-14. Status: decided (R-314). Sibling of the Lichess import
(`2026-12-01-lichess-import-design.md`, #435); everything not said here works
as that spec and its code do, and should share their code rather than copy it.

## Goal

A player links their Chess.com account in Settings by proving it is theirs
with a code in their public profile, then presses "Import from Chess.com" on
My games and their rated standard blitz, rapid and classical games of the last
12 months arrive as Imported games (source `chesscom`).

## Decisions

Owner (R-314, 2026-12-14):

1. Linking: the player types their Chess.com username; the app shows a short
   code; the player puts it in the Location field of their public Chess.com
   profile and presses Check; the app reads the public profile once and links
   the account when the Location contains the code. The code can be removed
   afterwards. Chess.com stays a linked username only, never a sign-in (R-68).
2. One Chess.com account links to at most one mychess account; a player has at
   most one linked Chess.com account and can unlink it in Settings.
3. Games: rated, `rules` `chess`, not from a custom start position, and of
   speed blitz, rapid or classical by R-312's rule on the game's TimeControl
   (the chess package's `gameSpeed`), so the speeds mean the same as for
   Lichess games. Chess.com's own `time_class` has no classical (its rapid
   covers long games too), so it is not used; bullet and Daily
   (correspondence) games, and games with no usable TimeControl, are ignored.
4. Import flow as Lichess (R-284, R-296): a button, first press the newest 200
   games of the last 12 months, later presses the games newer than the last
   import (up to 1,000), the cursor never older than the period, one import a
   minute per account, a game opens on Chess.com from its page.

Lead defaults (constants, cheap to change):

- The code is `mychess-` plus 8 random characters from an unambiguous
  alphabet, generated server-side, valid 30 minutes, one pending code per
  account (a new request replaces it). Matching is case-insensitive on the
  trimmed Location.
- Checking is limited to 10 attempts a minute per account.
- The stored provider account id is the username in lower case (Chess.com
  usernames are case-insensitive); the profile's display username is kept for
  showing.

## Chess.com API (public, no key)

- Profile: `GET https://api.chess.com/pub/player/{username}`; read `username`,
  `location` (may be missing), `player_id`. 404 means no such player.
- Archives: `GET .../pub/player/{username}/games/archives` lists monthly
  archive URLs; month: `GET .../pub/player/{username}/games/{YYYY}/{MM}` with
  `games[]`: `url`, `pgn`, `end_time` (s), `rated`, `rules`, `time_class`,
  `initial_setup`, `time_control`, `white.username`, `black.username`.
- The cursor is the newest `end_time` fetched (Chess.com has no start time
  per game in the archive; Daily games are not imported, so a long game ending
  after a later press is not a concern).
- Requests run one after another (Chess.com asks for serial access), with a
  generic app User-Agent and no personal contact details, a timeout and a
  byte cap; every response is parsed with zod; a game that does not parse is
  dropped and counted. 429 or 5xx or a network error is
  `chesscom.unavailable`; 404 is `chesscom.userNotFound`.
- A press reads the months from the newest back to the first month of the
  period (`importSince(now)`), stopping once it has enough games for the
  window or reaches a month older than the cursor.
- The base URL is configurable (as the Lichess one is) so E2E points it at a
  fake server; this session cannot reach api.chess.com, so tests use recorded
  fixtures shaped like the documented responses.

## Packages

- `packages/integrations`: `chesscomProfile` and `chesscomGames` clients.
- `packages/domain`: the link rules (code shape, expiry, matching the
  Location, one account per Chess.com username), `chesscomImportWindow` and
  `decideChesscomBatch` sharing the Lichess intake (side from
  `white.username`/`black.username` against the linked username,
  case-insensitive), `chesscomGameAddress(url)` accepting only
  `https://www.chess.com/game/live/{digits}` (and `/game/{digits}`), and
  `chesscom` added to the game sources.
- `packages/db`: the link stored as a provider account (`provider_id`
  `chesscom`, unique per username), the pending code in a short-lived
  verification row, `game_sync` accepting `chesscom` (migration generated and
  reviewed); in the export and removed with the account.
- `apps/web`: Settings card "Chess.com" (link flow: username, code with copy
  button and instructions, Check, linked state with Unlink); My games button
  "Import from Chess.com" when linked, a link to Settings when not; the same
  summary as the Lichess import; "Open on Chess.com" on a `chesscom` game's
  page. All text through the catalogue.

## Out of scope

Chess.com sign-in or OAuth, background sync, bullet or Daily games, re-checking
ownership after linking, coach visibility and Deviation.

## Testing

Unit tests on fixtures for the clients (parse, dropped games, 404, 429, 5xx,
timeout, byte cap, month walk), table tests for the domain rules, db tests for
the link uniqueness, cascade and cursor, web tests for the use cases and the
Settings and My games states, and one E2E journey against a fake Chess.com
server (link with the code, refused without it, import, second press brings
only newer games).

## Amendment (#502)

A month archive larger than the byte cap is skipped and counted; the
import goes on with older months and its summary says how many months were
skipped. An archive list over its cap is still `chesscom.unavailable`.
