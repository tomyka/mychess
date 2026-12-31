# Players page drill-down - design

Issue: #530. Owner decisions, 2026-12-29: ruling R-328 below. Mockup
(phone and desktop side by side, clickable):
https://claude.ai/artifact/N1byUzzqd9Edn5AqkYgK9N

## Why

The Players page (`/players`) shows everything at once: the search header,
the months' progress, the speed select, the games in "As White" and "As
Black" sections of family disclosures, and beside them the Prepare panel
with its own side chips and family list. The opponent's openings appear
twice, under two different colour words ("As White" and "I play Black"),
and the most likely line is not visible at a glance. The owner wants to
answer one question quickly: what will this opponent most likely play
against me?

## The ruling

- **R-328 Players drill-down** (new, owner 2026-12-29):
  - The search result reads in four levels:
    1. The colour the opponent had.
    2. Their openings in that colour, each with its share, the most frequent first.
    3. The variations of the chosen opening, each with its share within that opening.
    4. The games of the chosen variation.
  - The prep ticks of R-326 stay: the Player ticks several openings and
    runs one check over them.
- **Amends**:
  - R-190: the "As White" / "As Black" sections become the colour choice
    of level 1, showing one colour at a time. Counts and the score stay.
  - R-189: an opening's games are further split by variation (level 3).
    Families still group, largest first.
  - R-326: the Prepare panel's own side chips and family list go. The side
    follows the colour choice, and the ticks move onto the opening rows.
  - R-313: the speed filter applies to every level, prep rows included.

## Lead decisions (open to veto)

### Level 1: the colour

- Two toggle buttons: "They had White" (n games) and "They had Black"
  (n games). Under each, the Player's side: "For your games with Black" or
  "For your games with White". One is pressed.
- They replace both the colour sections (R-190) and the side chips
  (R-326). The Player's side is `facedSide(colour)`.
- The default is the colour the opponent has more found games in. On a
  tie, or with no games, the default is Black (the Player plays White).
  This is today's `prepSide` default, stated from the opponent's side.

### Level 2: the openings

- **Families**:
  - One family rule for the list and for prep: the family of the game's
    Lichess opening name; else the family of its ECO code's table entry;
    else "Other". This is #529's prep rule. Grouping (R-189) uses it too,
    so a nameless game with an ECO code no longer falls under "Unknown
    opening" in one place and under a named family in the other.
  - The rule lives in one function in `packages/chess`.
- **Order**: most games first, ties by name, "Other" last (R-189).
- **A row shows**:
  - the box (R-326);
  - the family name;
  - its share of the colour's shown games, as a bar and a percentage;
  - the number of games;
  - the score (+W =D -L);
  - "Most likely" on the first row that is not "Other";
  - a badge for how the Player's repertoire meets the opening:

    | Prep row | Badge |
    | --- | --- |
    | checkable, not flagged | Covered |
    | `noLine` or `noRepertoire` | Gap (amber; a Gap row can still be checkable and ticked) |
    | `notMet` | Does not arise |
    | `unmatched` | Not in the opening table |
    | "Other" | no badge, no box |

- **Prep data**: rows join the domain's family groups to `PrepRow`s by
  family name. The full words R-326 gives (the flagged move; the
  Player's own lines were dropped by R-329) appear for the chosen opening
  at level 3, under "Your repertoire here".
- **Ticks**:
  - Default ticks, disabled boxes, `tickKey`, ticks kept per side, the
    entry limit and its message all work as today (R-326).
  - Under the list: "Check N openings" and the one-off note. On the phone
    this bar sticks to the bottom of the openings screen.
  - The phone's opening screen also has an "Include in the check" box for
    that opening. It is the same tick.

### Level 3: the variations

- **A game's variation**: the part of its opening name after the first
  `:`, up to the first `,`, trimmed. "Ruy Lopez: Closed, Chigorin Defense"
  is "Closed". A game named by its family alone, or with no name, falls
  under "No variation named".
  - The owner was asked about depth and has not ruled, so this cut is the
    lead's. It is one function and easy to change.
  - The game's full name still shows at level 4, so the deeper line is
    not lost.
- **Order**: most games first, ties by name, "No variation named" last on
  a tie.
- **A row shows**: the share within the opening (bar and percentage), the
  number of games, the score, and "Most likely" on the first row when the
  opening has more than one variation.
- **Repertoire footer**: below the rows, "Your repertoire here" gives
  today's `RowDetails` words for the opening: the flag, not met, or not
  in the table. The Player's own lines are not listed, and with nothing
  to say there is no footer (R-329).

### Level 4: the games

- The chosen variation's games, newest first.
- Each shows today's game item: date and event; speed icon, opponent and
  result; the full opening name with its ECO code; the Lichess link.
- The colour is the level 1 choice, so a game does not repeat it (F1).
- The credit line (#348) closes the list.

### Layout

- **Desktop (`lg` and up)**:
  - The header, with the speed chips at its right.
  - The colour toggles across the width.
  - Three columns: openings, variations, games. The openings column
    carries the check bar at its foot.
  - The top opening and its top variation are chosen by default.
- **Phone**:
  - One level at a time. The first screen holds the header, the speed
    chips, the colour toggles and the openings with the sticky check bar.
  - Tapping an opening shows its variations, with a back link "Openings as
    White". Tapping a variation shows its games, with a back link naming
    the opening.
- **One component tree**: CSS shows all levels from `lg` up and only the
  current level below it. No viewport check runs in script.
- **Choices and history**:
  - Choosing a colour, opening or variation pushes a history entry with
    `window.history.pushState`, so the phone's Back goes up a level. Next
    keeps `useSearchParams` in step with it.
  - The query names only the level: `colour`, `opening` and `variation`.
    The FIDE ID stays out of the address, as `players/actions.ts` keeps it.
  - On a fresh load without a search, those parameters are ignored.
- **Resets**: changing the colour or the speed resets the opening and
  variation to the top rows. An opening or variation that the filter
  empties falls back to the top row.

### Speed filter

- Chips: "All speeds", then each speed found (R-313). They replace the
  select.
- The filter applies to every level and to the prep rows: `usePrepRows`
  receives the filtered games. Shares, counts and the badge then match
  what is on the screen.

### Progress, truncation, no games

- **Months' progress**: one status line under the player's name, "N of 12
  months ready" with a thin bar while months wait, and "All 12 months
  ready" once none do.
  - The unavailable and expired notes and the live regions stay as today
    (#347).
- **Truncation**: the truncation note sits under that line.
- **No games (R-327)**:
  - Both toggles show 0. The openings list holds the families the Player's
    repertoires cover for the side, unticked, with no share, bar or score.
  - Levels 3 and 4 do not show.
  - Today's lead text says why ("No games found against White ...").
- **A colour without games** while the other colour has some: that colour
  is treated the same way, with the `noGamesAgainst` text.

### Restore after Done

- The saved search keeps the side and the ticks, as today. The side gives
  back the colour.
- The opening and variation reset to the top rows.

### Accessibility

- The colour toggles and the speed chips are groups of toggle buttons
  (`aria-pressed`).
- **Opening rows**:
  - Each row has two targets, each at least 44 px: the box, and the row's
    button.
  - The box is labelled "Include {family} in the check".
  - The row's button chooses the opening (`aria-pressed` on desktop) or
    opens its screen (phone).
- **Variation rows** are buttons in the same way.
- **Headings**: each level is a `section` with a heading, which names the
  chosen opening or variation.
- **Phone focus**: on the phone, moving to a level puts focus on its
  heading.

### Out of scope

- Moves of found games and an in-app viewer (R-185).
- Prep by variation: ticks stay per opening family (R-328).
- A Lichess explorer panel.

## Design

- **`packages/chess`** (`openings/family.ts`):
  - `openingVariationHead(name)` gives the variation as above, or null.
  - `gameFamily(eco, name)` gives the one family rule. `prep-families.ts`
    uses it in place of its own choice.
  - Tests: cut at the comma, no comma, the family alone, no name, ECO
    fallback, "Other".
- **`packages/domain`** (`broadcast-game.ts`):
  - `groupByColourAndFamily` groups by each game's `family`, which the
    server sets with `gameFamily` (see "As built").
  - Each family group gains `share` (of its colour's games given) and
    `variations`: `{ variation: string | null, games, score, share }`,
    ordered as above, games newest first.
  - Tests: order, ties, shares summing per level, the unnamed group,
    newest first.
- **`apps/web/src/app/players`**:
  - `use-drill.ts`: colour, opening, variation and level; defaults,
    resets, fallbacks, and `pushState`.
  - `colour-switch.tsx`, `speed-chips.tsx`.
  - `opening-list.tsx`: rows (group joined to `PrepRow`), badge, box, and
    the check bar (today's `CheckButton`).
  - `prep-status.tsx`: today's `Flag` and `RowDetails`, for the repertoire
    footer.
  - `variation-list.tsx`, `variation-games.tsx`: `GameItem` and `Credit`
    move here from `game-list.tsx`.
  - `search-result.tsx`: the new layout, the compact progress, the
    no-games layout, and the restore.
  - Removed: `found-games.tsx`, `use-family-disclosures.ts`,
    `prepare-panel.tsx` (split into the files above), and the colour
    sections and disclosures of `game-list.tsx`.
  - Messages in `src/i18n/messages/en.json`: added for the toggles, chips,
    badges, level headings, back links, "Most likely", "No variation
    named", "Your repertoire here" and "Include in the check"; removed
    for the side chips and the disclosure summaries. No user-visible
    string in code.
- **E2E**:
  - `fide-search.spec.ts`: colour, then opening, then variation, then
    games, with shares in order.
  - `players-prep.spec.ts`: tick two openings, check, Done restores the
    side and the ticks.
  - @mobile: the drill-down with the back links and the browser's Back.
- **Docs**:
  - `docs/owner-rulings.md`: R-328.
  - `docs/CONTEXT.md`: **Opening family** gains the variation cut. The UI's
    "Variations" here is the opening-name variation, never a repertoire
    **Variation**.

## Slices

1. Chess and domain: the family rule, the variation cut, and grouped variations with shares.
2. Web: the drill-down page, prep on the opening rows, E2E, and the ux-designer sign-off in both themes at phone and desktop width.

## As built

Where the implementation (#530, #531, #533) differs from the design above:

- **The family is set on the server.** `gameFamily` reads the opening table for its ECO fallback, and the table stays out of the browser (`apps/web/src/app/client-eco.test.ts`). So `apps/web/src/server/fide-search.ts` adds `family` to each found game, and `groupByColourAndFamily` reads it. `gameFamily` lives in `packages/chess/src/prep/prep-families.ts`, beside the prep rule it shares.
- **Focus on a phone.** When the level changes on a phone, the new level's heading takes the focus; a `matchMedia` check decides that. Which levels show is still CSS alone.
- **Months' progress.** "All N months ready" shows once every month is ready. While some are unavailable, the line stays "N of 12 months ready" beside the unavailable note.
- **E2E.** `players-prep.spec.ts` ticks one opening, not two: the fixture player meets one family that Rokas's Petrov covers. The phone run goes down to the games level, up by the back link, then up by the browser's Back.
