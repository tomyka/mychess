# Pre-game prep - design

Issue: #522 (brainstorm). Owner decisions, 2026-12-22: rulings R-326 and
R-327 below. Mockups (phone and desktop):
`docs/design/2026-12-22-pre-game-prep.html`.

## Why

A repertoire is long-term training: Learn (R-22), Review (R-300) and
Practice (R-320). Checking an opening before a game is a short, one-off
refresher. It is not repertoire training, so it moves out of the
repertoire into its own flow. That flow starts from the opponent.

## The rulings

- **R-326 Pre-game prep** (new):
  - On the result of an opponent search (Players, R-171, R-305), the
    Player can prepare for a game against that opponent.
  - The Player chooses their own side.
  - Prep lists what the opponent plays against that side, from their
    found games, grouped by opening family (R-189). Each family carries:
    - its share of those games;
    - the Player's lines that meet it;
    - a flag where the Player has no line.
  - The Player ticks families and runs one check over the own-side moves
    of their lines there.
  - The check is temporary. It changes nothing, as a self-test does
    (R-321): no review date, Lapse, Allowance or Review budget is
    touched, nothing is stored, and no coach sees it. It ends with a
    score and the missed moves.
- **R-327 No games found** (new): when the search finds no games for the
  opponent, the same Prepare panel lists the opening families that the
  Player's repertoires cover for the chosen side. The Player ticks the
  ones to check.
- **R-321 amended**:
  - "Test yourself" leaves the repertoire page: both the summary action
    and the variation rows. The check it describes lives on as the prep
    check of R-326.
  - The repertoire keeps Learn, Review and Practice.

## Lead decisions (open to veto)

### What "the Player's lines that meet it" means

Found games have no moves, only the ECO code and the Lichess opening name
(`broadcast_games` stores no moves). The opening taxonomy (R-216) is the
same Lichess table, so a game's name gives a taxonomy entry, with its
moves and final position.

- **The opening of a game**:
  - The taxonomy entry with the game's exact name and code.
  - Failing that, the family entry of its ECO code (`ecoName`).
  - Failing that, the game falls under "Other": counted, never
    checkable.
- **Where the Player's lines meet it**:
  - Walk the entry's moves through the union of the Player's repertoires
    of the chosen side, own and assigned, not paused (as `coverOf`).
  - The walk goes by position key, so transpositions count.
  - It stops at the deepest position the Player's lines reach. That
    position is the **meeting point**. A position counts as reached
    only when the lines have a move from it or arrive at it by a move;
    an empty variation reaches nothing (#527). Four cases follow:
    - **Prepared**: the walk stops where the Player is to move, or at the
      end of the entry. The Player's own choice may leave the opponent's
      usual opening: 2. c3 against a Najdorf player still meets the
      Sicilian at 1... c5.
    - **Not met** (R-326, owner 2026-12-29): the walk stops at the start
      position, where the Player of White is to move, and none of the
      Player's first moves is the entry's. The opponent's opening never
      arises in the Player's games: 1. d4 against a Sicilian player. The
      row says so, counts the games, and is not checkable.
    - **No line**: the walk stops where the opponent is to move and the
      Player holds no reply to the entry's next move. The flag names the
      move: "no line after 1. e4 c6".
    - **No repertoire**: the Player has no repertoire with a move for
      the side. The row says so and is not checkable.
- **The family row**:
  - Families as R-189: largest first, "Other" last. A game's family is
    the family of its Lichess opening name, as the found games list
    shows it ("Russian Game" stays "Russian Game"); the taxonomy entry's
    family only when the game has no name; "Other" with neither (owner,
    #529). The taxonomy entry is used only for the meeting point. A
    named family none of whose games the table matches is counted, not
    checkable, and noted "not in the opening table".
  - The row shows the share of the opponent's games with that colour,
    and the names of the Player's variations that hold the meeting
    points.
  - A family is flagged when any of its games ends in "No line".
  - It is tickable when at least one of its games is prepared.
  - Prepared families are ticked by default; flagged-only families and
    "Other" are not.
- **The check's moves**:
  - Every own-side move, learned or not, on a line of the chosen side's
    repertoires that passes through a meeting point of a ticked family.
    That covers the moves leading to the meeting point and every
    continuation after it.
  - Each position key is asked once, in line order, across repertoires.
  - This is `selfTestItems` with a position filter, so the chess
    package gains one scope rather than a second walk.
- **The side**:
  - Two chips, "I play White" and "I play Black". They default to the
    side the opponent has more found games against. On a tie, or with no
    games, they default to White.
  - The opponent's colour in a game is the opposite of its `colour`.
- **No games (R-327)**:
  - Families come from the Player's variations of the side: each named
    by `classifyKeys` over its main line, as R-258.
  - All are unticked; the Player ticks the ones to check.
  - The scope is those variations' own-side moves.

### Flow and screens

- **Entry**: a "Prepare for this game" panel on the search result,
  above the found games (desktop: beside them).
- **Running the check**:
  - The check runs on the training screen in self-test mode: the header
    reads "Prep check", the end screen is R-321's, and nothing is synced.
  - The address carries only the side and the ticked taxonomy entries
    as ids into the bundled table, never the FIDE ID. Searched IDs stay
    out of addresses, as `players/actions.ts` keeps them.
  - The server recomputes the meeting points from the Player's current
    repertoires.
- **Back to Players**:
  - "Done" returns to Players and restores the last search from
    `sessionStorage`. That copy is per tab, kept on the device only, and
    gone when the tab closes.
  - Nothing is stored on the server.
- **"Test the missed moves again"** stays, as in R-321.

### Out of scope

- Moves of found games: an in-app viewer is a later issue (R-185).
  Matching stays by opening name.
- A saved prep per game (option C): the owner declined it.
- A Today card (option A): the owner chose B only.

## Design

- **`packages/chess`**:
  - `prep/opening-of.ts`: `openingOfGame(eco, name)` gives the taxonomy
    entry, or null.
  - `prep/meeting.ts`: `meetingPoint(entry, cover, side)` gives
    `{ kind: 'prepared', key } | { kind: 'noLine', key, move }`. It uses
    the cover from `coverOf`.
  - `prep/prep-families.ts`: `prepFamilies(games, repertoires, side)`
    gives the family rows, as the rules above. Also `coveredFamilies` for
    R-327.
  - `training/self-test.ts`: `selfTestItems(day, through?)`, where
    `through` is the meeting keys.
  - Tests: matching by name, by ECO code only and not at all; a
    transposition; the Player's deviation counted as prepared; a
    flagged family; assigned and paused repertoires; one key asked once
    across two repertoires.
- **`apps/web`**:
  - `players/prepare-panel.tsx`, built from the search snapshot and the
    Player's repertoires of both sides. A server action supplies the
    repertoires; they are read once per search and own-scoped.
  - The `prep` route mode in `lib/routes/training.ts` reads the side and
    the entry ids, parsed with zod: at most 50, each in the table's
    range.
  - The `loadTraining` scope `{ kind: 'prep', side, entries }`.
  - The training header and the end screen's "Done" target.
  - Remove the repertoire entry points:
    - `summary-line.tsx`'s Test yourself;
    - the variation rows' `SELF_TEST`;
    - the `selfTestPath(repertoireId, variationId)` builder, and its E2E
      `training-self-test.spec.ts`, which becomes the prep E2E.
  - Messages: Prepare panel, side chips, the flag, and the "Prep check"
    header. No user-visible strings in code.
- **E2E** `players-prep.spec.ts`, desktop and @mobile:
  - A seeded opponent's found games, with one family the Player's lines
    meet and one flagged. Tick, check, miss one, end; the score and the
    missed move are shown; Done returns to the restored search.
  - Reviews and Today are unchanged.
  - The no-games case lists the Player's families.
- **Docs**:
  - `docs/owner-rulings.md`: R-326, R-327 and the R-321 amendment.
  - `docs/CONTEXT.md`: **Pre-game prep** and **Meeting point** added;
    **Self-test** points to Prep check.

## Slices

1. Chess: opening of a game, meeting point, prep families, scoped self-test items.
2. Web: the Prepare panel, the prep route mode, the restored search, E2E.
3. Remove Test yourself from the repertoire, and migrate its E2E.
