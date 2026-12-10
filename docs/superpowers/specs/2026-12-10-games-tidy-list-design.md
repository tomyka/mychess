# Games: the tidy list (option A) - design

Issue: #484. Owner decision 2026-12-10: option A of the options page
(https://claude.ai/artifact/KZmvJJSVVQeFgvWhXKgejz). Owner answers in
this session, 2026-12-10: an Opening filter (by family) joins Side and
Result; a row shows its result as a colour stripe **and** a short word
(Won, Drew, Lost), so it reads without colour.

## What is wrong today

My games stacks a header, a switch, an intro line, a Lichess import card
and two segmented filter rows (seven choices) before the first game:
about 60% of a phone screen. Adding games lives in two places (Add games
in the header, Import from Lichess in its own card). There is no search,
and each row takes three lines.

## What changes

### 1. One header for both tabs

- Both Games pages (`/games`, `/games/opponents`) open with the title
  "Games" and, in the same row, the Add button (My games only; Opponents
  has nothing to add). It is there even with no games yet: a first sync
  that fills the list must keep its sheet open, so the button may not move.
- Under the title, a tab row: My games | Opponents. Same links and URLs as
  today's switch (`GamesSwitch`), styled as tabs (underline on the current
  one) instead of a segmented control. Its `aria-current` and labels stay.
- The intro lines go (`games.intro` on My games). Opponents keeps
  `fide.intro`, as it explains the FIDE ID search.
- Opponents' h1 becomes "Games" too. The tab says where you are.

### 2. One Add menu

- The header's Add button opens a sheet (the existing `Sheet`: a bottom
  sheet on a phone, a dialog from md) titled "Add games" with:
  - **Upload a PGN file**: link to `/games/import?from=file`, which focuses
    the file field.
  - **Paste PGN**: link to `/games/import?from=paste`, which focuses the
    text field.
  - **Sync from Lichess**: a button that runs today's import action in
    place, with "Last synced {time}" under it (relative, "2 hours ago";
    "Never synced" before the first sync). Its summary and notes (today's
    `ImportSummary` and `Notes`) show in the sheet; the list behind it
    refreshes. When no Lichess account is linked, this item is the link
    "Connect Lichess to import your games" to Settings instead.
- The separate Import from Lichess card under the header goes.
- The empty state (no games, no search, no filters) is one line pointing
  to Add games in the title row, with no controls under it.

### 3. Search plus one filter sheet

- **Search box** above the list: "Search opponent or opening". A GET form;
  submitting puts `q` in the URL and goes back to page 1. It matches,
  case-insensitively, a part of the opponent's name, the ECO code or the
  opening name. `q` is trimmed, at most 100 characters; empty means no
  search. `%`, `_` and `\` in it are literal.
- **Filters**: Side (All, White, Black), Result (All, Won, Drew, Lost) and
  Opening (All openings, then each opening family found in the player's
  own games, A to Z, with its game count).
  - Phone: a "Filters" button, showing the number of active filters,
    opens a sheet with the three choices and a "Show games" button. The
    sheet is a GET form, so it works before JavaScript.
  - From md: the three choices are inline native selects in the same row
    as the search box; changing one applies it.
- **Opening family** is `openingFamily` (packages/chess): the opening name
  before the first `:`. The URL carries it as `opening`. A family not
  among the player's games matches nothing (the list says so).
- Under the controls, one status line: "{shown} of {total} games", then
  the active filters, then "Clear filters" (a link to plain `/games`)
  when any filter or search is set. This replaces today's "shown" line
  under the list; Show more stays under the list.

### 4. Rows

- **Phone (under md)**: a two-line row with a colour stripe on its left
  edge (green won, red lost, grey drew, dashed for unfinished):
  - line 1: "vs {opponent}" and, at the end, the date;
  - line 2: the result word, the opening (ECO and variation, as
    `Opening` writes it today), and at the end the side swatch with
    White or Black.
  - The event moves to the game page only (it is already there).
- **From md**: a table with the columns Result (stripe and word), Date,
  Opponent, Opening, Side, Event. The opponent cell's link stretches over
  the whole row, so the row opens the game, as today.
- About 7 rows fit on a phone screen instead of 3.

### 5. Last synced time

`game_sync` today moves only when a sync brings games, so a sync that
finds nothing leaves no trace. The table gets `synced_at` (when the last
successful sync ran, nothing fetched included), and `last_game_at`
becomes nullable, so a player's first sync with no games can still be
recorded. `readGameSync` keeps returning null when there is no cursor.
A refused sync (rate limit, Lichess down, not linked) changes nothing, as
today. The account export includes `synced_at`.

## Not in this slice

- Options B (openings first) and C (review inbox): later slices that can
  reuse this row, Add menu and tabs.
- Sorting other than newest first.
- The Opponents part's own body (the FIDE search) beyond the shared header.

## Acceptance criteria

- [ ] Both Games pages: title "Games", Add in the title row (My games
      only, with or without games), tabs My games | Opponents; no intro
      line on My games.
- [ ] Add opens one sheet: Upload a PGN file, Paste PGN (each focusing its
      field on the Add games page), Sync from Lichess with its last synced
      time, or Connect Lichess when none is linked.
- [ ] A Lichess sync from the sheet shows its summary there and refreshes
      the list; a sync with no new games still updates the last synced time.
- [ ] Search finds games by a part of the opponent's name, the ECO code or
      the opening name; it keeps the filters and starts at page 1.
- [ ] Side, Result and Opening filters: a sheet on a phone, inline selects
      from md; the Opening list is the player's own families with counts.
- [ ] The status line counts the games and offers Clear filters when
      anything is set.
- [ ] Rows: two lines with stripe and result word on a phone; a table from
      md; the whole row opens the game.
- [ ] Unit, db and E2E tests (games.spec.ts and games-lichess.spec.ts
      updated); screenshots at phone and desktop width in both themes;
      gate and E2E green.
