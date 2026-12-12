# Repertoire screens

The repertoire screens: **My repertoires** (`/repertoires`), the repertoire
page (`/repertoires/[id]`, browse and builder on one page; the assigned one
at `/repertoires/assigned/[id]`; the coach's read-only view of a shared one
at `/coach/students/[playerId]/repertoires/[repertoireId]`), the
**Repertoire screen** (`.../manage`, R-226) and the PGN import
(`/repertoires/import`). First built in S3 (#253); sections 1 to 4 restyled
to Ocean in #381 part 4 (spec
`docs/superpowers/specs/2026-11-26-repertoire-screens-design.md`, rulings
R-225 to R-227), signed off 2026-11-26; the sign-off findings were fixed
the same day, and the phone board height and long names were decided then
(section 2, Board height and Long names). The page's desktop layout was
tidied in #415 (spec
`docs/superpowers/specs/2026-11-30-repertoire-view-tidy-design.md`, rulings
R-253 to R-256: the board bar, the inline move list, folding, the summary
on `lg`), signed off 2026-11-30, and made clearer in #419 (spec
`docs/superpowers/specs/2026-11-30-repertoire-view-clarity-design.md`,
rulings R-260 to R-267: muted and shortened sidelines, the "+N" badge,
the position in the desktop bar, one filled button, the card level with
the bar, the compact header, larger coordinates), signed off 2026-11-30
(README, Sign-off). Variation learning (#425, spec
`docs/superpowers/specs/2026-12-01-variation-learning-design.md`, rulings
R-269 to R-275) made the page open on a variation list, a variation open on
its own with its moves, Learn variation the one way to start learning, and
removed "I know this", Learn N today, Learn this line and the bar's
position; signed off 2026-12-01. Vocabulary from
`docs/CONTEXT.md` (Repertoire, Variation, Move, Answer, Line,
Transposition, Comment, Coach note, Personal note);
tokens from `apps/web/src/app/tokens.css` (see `README.md`); shared classes
from `apps/web/src/app/buttons.ts` (`PRIMARY_BUTTON`, `SECONDARY_BUTTON`,
`TONAL_BUTTON`, `COMPACT_TONAL`, `DANGER_BUTTON`), `settings/styles.ts` (`SECTION`,
`DANGER_SECTION`, `SECTION_TITLE`) and `status-line.tsx` (`StatusLine`).
The layout code is in `apps/web/src/app/repertoire-view/`
(`repertoire-frame.tsx`, `RepertoireFrame`, owns the grid, every cell's
place and spacing, and the phone height budget; the page and its loading
state both render it).

Sketches use English placeholders; the copy is in the message catalogue
(English only, R-217). Labels must still not depend on their English length.

## Rules for all the screens

- **Nothing overlays the board** (`training-screen.md`): no menus, toasts,
  dialogs or confirmations over it. Confirmations, the promotion choice and
  every message sit in the panel, inline, pushing content down. No
  exception since #425: the "I know this" popover over the board's lower
  part (R-253) went with the control (R-274).
- **The panel is for studying** (R-226). Rename, Download PGN, Add from PGN,
  share, assign, pause, make my own copy and delete live on the Repertoire
  screen (section 3), opened from the page's More button.
- **One status line per screen** (`StatusLine`, `role="status"`) for
  refusals and outcomes; on the repertoire page it sits under the board row
  and the builder row, outside the scrolling panel. Field saves (comment,
  personal note, rename) have their own status line under the field.
  Refusals are catalogue keys, shown in the `error` tone with the words.
- **Touch targets** are at least 44px on a phone (`min-h-touch`,
  `min-w-touch`), including move chips, variation rows and the four draw
  colours. From `lg` the move chips are compact (28px high): a pointer is
  precise there, and the inline list fits more moves to a line.
- **No fixed widths on text.** Buttons may wrap to two lines on a phone;
  primary actions never truncate. A repertoire name may clamp to two lines
  in a list card, with the full name in `title` and the accessible name. In
  the page's own header it wraps in full, never clamped: the end of a name
  ("6.Be3 Ng4", "8.a4 sistema") is what tells a player's repertoires apart
  (section 2, Long names). Variation titles are never clamped (R-158): the
  variation rows and the open variation's heading wrap in full at every width
  (the closed variation line that truncated on a phone went with R-275).
  Only the reason beside an unavailable Learn variation clamps, to two
  lines, as it names another variation in full.
- **Progress reads the same as on Today** (R-177, R-225): the `LearnedBar`
  (`learned` on the `border` track, 6px, decorative) and a text line, "64%
  learned · 3 due", "New · 15 moves" when nothing is learned, and
  **Mastered** as Today's pill (R-178). The due count shows only above
  zero. Move states are not shown in the move list. Paused and Own copy are
  neutral pills (a `border-strong` outline and `fg-muted` text, no fill, so
  they do not read as buttons); Overdue is `error-subtle`.
- **Tokens only;** no `dark:` classes are needed on these screens.
- **Times** are formatted with `Intl` in the account's time zone
  (Europe/Vilnius by default): today as a time, this year as day and month,
  older with the year.

## 1. My repertoires (`/repertoires`)

### Phone, 390px

```
+--------------------------------------+
| MyChess                         (GN) |  shell top row (tab page)
+--------------------------------------+
| My            [Import PGN] [ New ]   |  PageHeader: h1 text-2xl bold;
| repertoires                          |  Import PGN SECONDARY, New PRIMARY
| Build your openings or import PGN.   |  intro, fg-muted
| [  All  |  White  |  Black  ]        |  side filter (R-242), 44px
| Needs you today                      |  h2 text-lg semibold
|  +--------------------------------+  |
|  | +-----+ Sicilian, Taimanov     |  |  CARD; board 72px | name, clamp 2,
|  | |board| [Assigned] [Overdue]   |  |  tag and badges
|  | | 72px| Black · R. Vaitkus ·   |  |  meta line, fg-muted
|  | +-----+ due Dec 20 · 6 variations|  |
|  |         · 125 moves            |  |
|  |         ==========-----------  |  |  LearnedBar, 6px
|  |         16% learned · 51 due   |  |  standing line
|  |         [ Review 51 ]          |  |  the one button (R-243), TONAL, 44px
|  +--------------------------------+  |
|  +--------------------------------+  |
|  | [board] London System          |  |  own: no tag
|  |         White · 2 variations ·   |  |
|  |         29 moves · changed ... |  |
|  |         New · 15 moves         |  |
|  |         [ Learn 1 variation ]    |  |
|  +--------------------------------+  |
| Up to date                           |
|  +--------------------------------+  |
|  | [board] Italian Game           |  |  no button
|  |         White · 8 variations ... |  |
|  |         ===========  Mastered  |  |
|  +--------------------------------+  |
+--------------------------------------+
| Today   Repertoires   Games          |  tab bar
+--------------------------------------+
```

**New** opens the create form inline under the header, pushing the filter
and the list down:

```
| My repertoires  [Import PGN] [ New ] |
|--------------------------------------|  rule
| New repertoire                       |  h2
| Name [______________________________]|
| Side [(o) White      ] [( ) Black   ]|  radio cards
| [             Create               ] |  PRIMARY, full width
| Cancel                               |  QUIET, closes the form
| [  All  |  White  |  Black  ]        |
```

### Desktop, 1280px

```
+------------------------------------------------------------------------------+
|  MyChess          Today  Repertoires  Games      Coach                (RV)  |
+------------------------------------------------------------------------------+
|   My repertoires                                   [Import PGN] [ New ]     |
|   Build your openings or import PGN.                                        |
|   [  All  |  White  |  Black  ]                                             |
|   Needs you today                                                           |
|   +-------------------------------------+  +-------------------------------+|
|   | [board] Italiskoji partija          |  | [board] 1...e5                ||
|   |  88px   White · 8 variations · ...    |  |         Black · 4 variations ...||
|   |         ------- New · 52 moves      |  |         ------- 10% · 3 due   ||
|   |         [ Learn 1 variation ]         |  |         [ Review 3 ]          ||
|   +-------------------------------------+  +-------------------------------+|
|   Up to date                                                                |
|   ...                                                                       |
+------------------------------------------------------------------------------+
    CONTENT (max-w-content, 1040px); cards in two columns from md
    (R-249)
```

### The filter

All / White / Black (R-242) replaces the two side sections. Three links in
a `nav` named "Side" (`?side=white`, `?side=black`, none for All), drawn
as a segmented control 44px high: a `sunken` track with no padding; each
segment is the whole 44px target, `text-sm` semibold, with a 4px
transparent border and its fill clipped to the padding box, so the chosen
one (`aria-current="true"`) shows as a `surface` pill inset in the track,
with `fg` text and a 1px `border-strong` edge (`inset-ring`; 3.1:1 on
`sunken` in light, 4.1:1 in dark), because the near-white fill alone does
not mark the choice (WCAG 1.4.11). The others are `fg-muted` (5.3:1 and
7.7:1 on `sunken`). Full width on a phone; from `sm` its own width,
segments at least 112px (`min-w-28`), so it does not stretch across the
1040px column.
It lives in the URL only, so opening the tab again shows All
((R-245 to R-252), owner question 4). Not shown when the account has no
repertoire.

### Sections

- **Needs you today:** the repertoires whose card has a button (R-243): due
  ones first in the `dueByRepertoire` order (R-207), then those with a
  variation to learn today in learn order (R-145). (*Provisional*, owner question
  2: a repertoire whose variations a day are used has no button and is not
  here.)
- **Up to date:** every other repertoire in learn order (R-145), then a
  coach's teaching material by name ((R-245 to R-252), owner question 3).
- A section with no card is not shown; under White or Black with nothing
  of that side, the line "No White repertoire yet." (or Black) shows
  instead ((R-245 to R-252), owner question 6).
- Each section is a `section` named by its `h2`, its cards a `ul`.

### Cards

The same card on Today (R-244; `apps/web/src/app/repertoire-card/`).
Items marked (R-245 to R-252) follow the plan's answer to an open owner
question (spec `docs/superpowers/specs/2026-11-30-repertoire-cards-design.md`,
Open questions) and are corrected at sign-off (#412).

- **One card for every kind**: own, assigned, fork, teaching material. A
  `CARD` (`p-3`, `gap-3`) holding the board and, beside it, the words
  (a column, `gap-2`: name line, meta line, progress, button). The same
  card on Today, with no denser variant (decided before the build, plan
  Task 0: the button beside the standing line wraps back under it at
  375px).
- **Board** (R-241): the split position, variation 1's main line from its
  root to the first position where variation 1 holds more than one move
  ((R-245 to R-252), owner question 1), else its last position; the start
  position for an empty repertoire; oriented to the repertoire's side. A
  static board (`BoardThumbnail`): the `board-light` / `board-dark`
  squares and the live board's cburnett pieces, no coordinates, no marks,
  72px on a phone and 88px from `md`, `rounded-board`, at the card's top.
  Both sizes are multiples of 8, so every square is a whole pixel (9px,
  11px) and the squares' edges stay sharp. Decorative:
  `aria-hidden="true"`; everything it says is in the card's words.
- **Name line:** the name (`text-base` semibold, clamped to two lines, the
  full name in `title` and the accessible name), the tag (**Assigned**
  `accent-subtle` pill, **Own copy** neutral outline pill, none for own),
  then the Overdue, Paused and Updated badges where they apply.
- **Meta line:** the side first, then own and fork "N variations · N moves ·
  changed <date>"; assigned "<coach> · due <date> (or no deadline) · N
  variations · N moves"; a fork ends with "Copy of <coach>'s repertoire";
  teaching material ends with "Assigned to N" (R-230; (R-245 to R-252), owner
  question 8).
- **Progress:** the bar and line of the rules above (R-225). None on
  teaching material (R-230) or a repertoire without moves.
- **The one button** (R-243): **Review N** when moves are due, else
  **Learn 1 variation** (R-273) when the repertoire has a variation in
  progress, or a next variation with new moves and a variation of the day left
  (R-269), else none; never on a paused assignment or
  teaching material. `TONAL_BUTTON` (`accent` on `accent-subtle`, 5.0:1
  and 6.6:1), full size, at least 44px, its own width, at the start of the
  words column under the standing line, described by the name ("Review 8,
  Sicilian Najdorf"). Not filled: a column of filled accent buttons
  competed with Today's hero (Start review) and the header's New, the
  pages' main actions; the card's button belongs to the content.
- **The card opens the repertoire:** the name is the link (to the
  repertoire page, or the assigned page for an assignment); its `::after`
  covers the card, so a tap anywhere but the button opens it, and the
  focus ring is drawn round the whole card. The button sits above it
  (`relative z-10`): no control nests in another. The link is described by
  the meta line and the progress line.

### Height on a phone

Measured before the build (plan
`docs/superpowers/plans/2026-11-30-repertoire-cards.md`, height note;
checked again at sign-off): the page padding, header, filter and first
heading take 230px under the top row, so the first card starts at
y = 286. With real names and meta lines (the words column is 231px wide at
375px, so a name and a meta line each often take two lines) a card with a
button is about 212px, an assigned one 218px, a card without a button
about 140 to 166px. 375 x 667 shows the first card whole and the second
card's board, name and tag, so the list visibly goes on; 390 x 844 two
whole cards. On Today the first card starts at y = 432, under the hero:
at 375 x 667 its button falls under the tab bar, which is accepted, as the
hero above holds Start review and Learn.

The loading state's skeletons take these heights: the filter 44px (336px
wide from `sm`), cards 212px on a phone and 190px from `md`.

### States

- **Loading** (`loading.tsx`): the header, then skeletons (`sunken`) for
  the filter and three cards in the card's height.
- **Empty** (no repertoire at all): "You have no repertoires yet" and the
  create form open under it; no filter; Import PGN stays in the header.
- **Refusal** (blank or too long name, the repertoire limit): the form's
  status line, the field `aria-invalid`; the typed name stays.
- A new repertoire opens in builder mode.

## 2. The repertoire page (`/repertoires/[id]`)

One page, two modes, **browse** (default) and **builder** (the Edit
switch); the assigned page and the coach's shared view are the same page
without Edit. A new repertoire with no variations opens in builder mode.

Two views in either mode (R-275): the page opens on the **variation list**
(the summary, then a row per variation, no move list); opening a variation
shows the **variation view** ("All variations", the variation's heading and
progress, then its moves). A link that names a variation (`?variation=`, from
an import or the training screen's "Open the variation") opens that
variation's view directly. Builder mode navigates the same way.

### Phone, 390px, browse: the variation list

```
+--------------------------------------+  390 x 844
| [<] Sicilijos gynyba,    Edit[o ] [:]|  top bar, ONE row: back 44x44; the
|     Taimanovo variantas              |  name text-base/5, wraps in full;
+--------------------------------------+  Edit (word + switch); More 44x44
|                                      |  ("Repertoire options"); no avatar
|            B O A R D                 |  the first variation's root; takes
|                                      |  no move on the list (R-275)
|                                      |  radius 0, flipped for Black
+--------------------------------------+
|                                      |  board row: empty, its 60px kept
+--------------------------------------+  (min-h-15), so the board does not
| 16% learned  [ Review 51 ]           |  resize on opening a variation;
|                                      |  no comment strip on the list
|  Sicilian Defense: Taimanov      >   |  the panel scrolls from here:
|  =========-------------              |  summary row (Review N the one
|  64% learned · 4 due                 |  filled button, R-264, R-275);
|  In progress                         |  variation rows, full titles, each a
|--------------------------------------|  button with a chevron; standing;
|  Sicilian Defense: Taimanov,     >   |  the learn note, fg-muted
|  Bastrikov Variation                 |
|  ======---------------               |  dividers between rows
|  12% learned                         |  (divide-border)
|  Finish Sicilian Defense:            |  a variation that cannot start now
|  Taimanov first                      |  names the one to finish (R-270)
|--------------------------------------|
|  ...                                 |
+--------------------------------------+
| Today   Repertoires   Games          |  tab bar
+--------------------------------------+
```

### Phone, 390px, browse: a variation

```
+--------------------------------------+
| [<] Sicilijos gynyba,    Edit[o ] [:]|
|            B O A R D                 |  the variation's position
+--------------------------------------+
|                       [|<] [<] [>]   |  board row: the steps only (R-240)
+--------------------------------------+
| 5... Qc7 Perejimas i anglu ataka.    |  comment strip, accent-subtle,
|                                      |  pinned; 2 lines, then More
+--------------------------------------+
| 16% learned  [ Review 51 ]           |  summary row, as on the list
| < All variations                       |  TEXT_LINK with the back chevron
| Ch 1/6 · Sicilian Defense: Taimanov  |  h2, semibold, wraps in full
| =========-------------               |  the variation's standing
| 64% learned · 4 due                  |
| 1. e4  c5  2. Nf3  e6  3. d4  cxd4   |  move list, inline, wrapping
| 4. Nxd4  Nc6 ... 7. Qd2              |  (R-254), 44px chips
| | 7. Qf3  Ne5  8. Qg3 (+1)  8... h5  |  sideline: text-sm, muted (R-260);
| |  9. Qh4  Nf6 [... 3 more]          |  shortened (R-261); "+N" (R-262)
| 7... Nf6  8. O-O-O ...               |
| [ Learn variation (12) ]               |  under the moves below lg (R-275),
| My note ...                          |  COMPACT_TONAL; personal note
+--------------------------------------+
| Today   Repertoires   Games          |
+--------------------------------------+

  A variation that cannot start now:
| [Learn variation] Finish Sicilian      |  aria-disabled, still focusable,
|  Defense: Taimanov first             |  the reason beside it, fg-muted,
                                          clamped to 2 lines
```

- **One row above the board** (back, name, Edit, More). The avatar (account
  menu) is not in this row below `lg`: on this one screen every pixel of
  the row goes to the name, and the account menu is one tab away. The name
  is `text-base/5` (16px on 20px lines) below `lg`, so a two-line name sits
  inside the 44px row without making it taller.
- **Board row (R-240, R-275):** in a variation while browsing (own with Edit
  off, assigned, a coach's shared view) it is start, back and forward at
  the row's end; a move is played on the board (drag, tap-tap, the
  keyboard cursor) or chosen in the move list. The typed-move field is
  for building only (the builder below); the promotion choice replaces
  the row in both modes. On the variation list the row is empty but keeps
  its 60px (`min-h-15`, the frame's `--rows-out`), so the board is the
  same size on the list and in a variation; the board shows the first
  variation's root (or, back from a variation, that variation's root) and takes
  no move there.
- **Fixed region:** the top bar, the board, the board row, the builder
  row, the status line and the comment strip never scroll; the panel's
  scroller below them does. The summary row is first in the scroller in
  both views.
- **Board height (phone, below `lg`).** The page is a fixed-height column
  (`100dvh - shell chrome`). The board's cell may shrink, the panel keeps
  its room, and the board is the largest square that fits its cell, centred:
  - board cell: `flex: 0 100 100vw` (`grow-0 shrink-[100] basis-[100vw]`),
    `min-h-28` (7rem), `container-type: size`, `justify-center`; the board
    inside it `w-[min(100cqw,100cqh)]`. From `lg` the cell drops these
    (`lg:basis-auto lg:[container-type:normal]`) and keeps its desktop width.
  - bar cell (board row, builder row; #415): its own height, right under
    the board, where those rows always sat on a phone. The board row is
    60px even when empty (the variation list).
  - panel cell (status line, comment strip, scroller): `flex: 1 1 12.75rem`
    (a one-line comment 36, scroller 168 = 204px; with the bar's 60px board
    row the same 16.5rem as before #415), `min-h-0`. In Edit mode the bar
    also holds the builder row (52px), so the basis is 9.5rem. The coach's
    shared view (`noteStrip`, a 44px note strip) is 14.75rem, Edit 11.5rem.
    The frame picks the Edit basis when a builder row is present.
  - The board's shrink factor (100 against the panel's 1) makes the board
    give up the height first, down to 7rem; only then does the panel shrink.
    The comment strip and the status line live in the panel cell and the
    builder row in the bar, so none of them resizes the board while the
    player steps through moves or goes between the list and a variation;
    only the name's line count, the viewport and the builder row (Edit
    mode in a variation: the variation list has no builder row, so on a phone
    the board is 52px taller on the list in Edit) do.
  - Results (a name of up to two lines; the scroller without a comment
    strip / with a one-line comment; production build, both themes the
    same, 2026-11-26; 390 x 844 measured again after #415 on a dev build:
    board 390, bar 60, scroller 286, Edit bar 112, scroller 234; and after
    #425: board 390 on the list and in a variation): **390 x 844** board
    390, scroller 286 / 250px; **375 x 667** board 296, scroller 203 /
    167px; **390 x 664** (an iPhone in Safari with its bars) board 293,
    scroller 203 / 167px; **640 x 400** (200% zoom) board 112, scroller
    120 / 84px; **768 x 1024** board 652. At 375 x 667 the list shows the
    summary row and the first variation row whole, the second row's title,
    so the list visibly goes on. Draw mode's swatches and hint take the
    scroller's room (59px at 375 x 667, none at 640 x 400): while drawing
    the player looks at the board.
  - Not chosen: a 19rem panel would show more of the list at 375 x 667 but
    leaves a 255px board (32px squares) there and on every in-browser
    iPhone; the board dominating comes first, and selecting a move scrolls
    the panel to it (`block: 'nearest'`).
- **Long names.** Never clamped (the end tells repertoires apart). Below
  `lg` the name gets the row's width less back, Edit and More, about 170px
  at 375 (about 19 characters a line, broken at words): up to about 30
  characters fit the 44px row in two lines ("Sicilijos gynyba, Taimanovo
  variantas", 37 characters, takes two lines at 390 and three at 375,
  where the top bar grows from 52 to 68px and the board from 296 to 280);
  each further line adds about 16 to 20px to the top bar, which the board
  gives up, not the panel. The 80-character maximum is five lines
  (100px) at 375, a board about 56px smaller. The full name is also the
  board's accessible name and the Repertoire screen's h1.
- **Summary row** (both views): "16% learned" (the list card's progress
  words without the due part: "New · N moves", "Mastered" as the pill),
  then **Review N** for the whole repertoire (R-142) when N > 0, on one
  wrapping row (`flex flex-wrap items-center gap-x-2 gap-y-1`). Review N
  is the page's one filled button (`COMPACT_PRIMARY`, R-264, R-275); there
  is no Learn N today (R-272): learning starts from a variation. Side and
  variation count are not repeated (the board's orientation and "Ch 1/6"
  say them). Builder mode and an empty repertoire have no summary row.
  From `lg` (R-256, R-266) the `LearnedBar` runs across the panel with
  the words ("16% learned", "New · 12 moves") at the end of its row, and
  Review sits on its own row under it.
- **The daily-limit line** (R-269): once the repertoire's variations a day
  are used while variations with new moves are left, the summary says so
  once, under Review: on a phone the full sentence, "Daily limit reached:
  1 variation a day." and **Change the limit**
  (`training.repertoire.limitReached`, `limitSettings`); from `lg` one
  short line, "No variations left today." and **Change**
  (`repertoires.summary.limitDone`, `limitChange`); with 0 variations a day
  for the repertoire, "Review only: ...". One of the two is `display:
  none` at each width. The variation rows never repeat it; only an open
  variation's unavailable Learn variation names it as its reason.
- **Assigned status strip** (second line of the summary, `text-sm`): the
  coach's name (semibold) · "deadline <date> · in N days", "deadline today", or the
  Overdue pill; the Paused pill. No urgency colour before the deadline.
- **Coach's shared view:** the summary row is the player's name and
  **Progress**; the read-only sentence goes under the move list (where the
  coach writes a Coach note). The variation rows carry the title and chevron
  only (the coach does not train it).
- **Scroller spacing below `lg`:** `gap-3 pt-2 pb-3` (from `lg`: `gap-4`,
  no padding, as before).
- **Comment strip** (a variation only; none on the list): the current
  move's Comment, or the variation intro (R-66) at the root: `accent-subtle`,
  the move ("5... Qc7") semibold, then the text; clamped to two lines past
  140 characters with **More** / **Less**. On the assigned page a muted
  lead-in names it "Coach note from <coach>" (on a coach's own repertoire
  a Comment is a Coach note, `CONTEXT.md`). No strip without a text. In
  builder mode the comment is the panel's field instead. A 2px left edge
  in the `comment-edge` token sets it off the page in the dark theme (the
  accent, as `accent-subtle` is close to `bg` there); transparent in
  light.

### The variation list

- **A list, always open** (R-275; replaces the closed variation line and its
  disclosure): a `ul` named "Variations", rows divided by `border` hairlines
  (`divide-y divide-border`), no inner scroller (the panel scrolls).
- **A row is one button** (`min-h-touch`, `px-3 py-2`, `rounded-control`),
  named by the variation's title and described by its standing and note:
  the title in full (R-158, `break-words`), then for a player who trains
  it the `LearnedBar` and "64% learned · 4 due" / "New · 18 moves" /
  Mastered, then the **learn note** in `text-sm fg-muted`. While
  browsing a chevron (`FORWARD_ICON`, 20px, `fg-muted`) ends the row, so
  it reads as a way into the variation; hover and press tint the row
  `sunken`. Choosing it opens the variation.
- **Learn notes** (R-270), the server's answer, never decided in the page:
  **In progress** on the variation in progress; **Finish <title> first** on
  every other variation while one is in progress (the title as the page
  titles it); nothing on a variation that could start, has nothing new, or
  is refused only because today's variations are used (the summary's limit
  line says that once for every variation).
- **No current row on arrival:** the page opens with no row marked.
  Coming back from a variation marks that variation's row current
  (`aria-current`, semibold, the row tinted `sunken`, the same tint as
  hover) and focus returns to it. (The earlier note's `accent-subtle`
  current row was never built: the code has always used `sunken`.)
- **Builder mode:** the same rows without the chevron, each with
  **Rename variation** and **Delete variation** (`SECONDARY_BUTTON`) under its
  title; rename in place, delete after the inline confirmation; **Add
  variation** ends the list. No standing and no learn notes in builder
  mode.

### The variation view

- **"All variations"** first: a `TEXT_LINK` button with the back chevron
  (`BACK_ICON`), 44px high, back to the list (the board returns to the
  variation's root, the list marks the variation current and focuses it).
- **The heading:** "Ch 2/6 · <title>", an `h2`, semibold, wrapping in full
  at every width (R-158; the closed line that truncated on a phone is
  gone). It takes focus when the variation is opened from the list
  (`tabIndex=-1`, no outline: the focus is for screen readers and the
  keyboard's next Tab).
- **Progress:** the variation's `StandingLine` under the heading, for a
  player who trains it.
- **Moves:** the move list (below), then, below `lg`, **Learn variation
  (N)**, then the personal note on a move.
- **Learn variation (N)** (R-272, R-275), N the variation's new moves: a link
  (`COMPACT_TONAL`, 44px) that starts or continues the variation's learn
  session; tonal, as Review is the one filled button. While another
  variation is in progress or today's variations are used it is a plain
  "Learn variation" with `aria-disabled` (focusable, so its reason is
  found) and its reason beside it in `text-sm fg-muted`, clamped to two
  lines ("Finish <title> first", "No variations left today"); it is
  described by that reason. Nothing for a variation with nothing new, in
  builder mode, for a viewer who does not train the repertoire, or on a
  paused assignment. Below `lg` it sits under the move list; from `lg` it
  is in the bar under the board (below).
- **Empty variation:** "No moves yet" (browse) or "Play the first move on
  the board" (builder).
- **Empty repertoire:** "Play the first move on the board, or add games
  from PGN." and **Add from PGN**; no summary row, no variation list, no
  Download.

### Phone, 390px, builder

```
| [<] Sicilijos gynyba,    Edit[=o] [:]|  switch on
|     Taimanovo variantas              |
|            B O A R D                 |  the list: takes no move
|                                      |  board row: empty, 60px kept
|  Sicilian Defense: Taimanov          |  no summary row in builder; each
|  [Rename variation] [Delete variation]   |  row: title, then its two buttons
|--------------------------------------|
|  ...                                 |
|  [Add variation]                       |  ends the list

  A variation opened:
|            B O A R D                 |  playing a move adds it
|            [|<] [<] [>] [kbd Type]   |  board row; Type opens the field
| [ Remove move ]  [ Draw ]            |  builder row, fixed
|  < All variations                      |
|  Ch 1/6 · Sicilian ... (B48, 6. Be3) |
|  Comment [________________________]  |  textarea, R-105
|  1.  e4   c5 ...                     |

  Type open:
| [Type a move               ][>]      |  the field on its own row, focused
|            [|<] [<] [>] [kbd Type]   |  (Type aria-expanded="true")
```

- **The typed move (R-240)** is `MoveEntry` (`app/board/move-entry.tsx`;
  the training screen has no typed move since R-279, #428): below `lg` the field
  waits behind **Type** (the keyboard icon, TONAL), after the step buttons
  at the row's end, so it neither takes the panel's room nor opens the
  keyboard over the board. Type opens the field on a row above the
  buttons and focuses it; a taken move or Escape closes it and gives the
  focus back to Type; a refused move keeps it open with its text. From
  `lg` Type is hidden and the field is always shown, the step buttons
  beside it on one row. The field is disabled while saving.
- **Draw mode:** the builder row becomes four 44x44 swatches (green, red,
  yellow, blue; an inset 1px `border-strong` ring, 3.55:1 on the dark panel;
  the chosen one a 2px `fg` ring and a check) and **Done**; the hint sits
  under them in a `sunken` box. At the variation root Draw is unavailable
  (`aria-disabled`, half faded) and says "Choose a move first: marks belong
  to a move".
- **The first move in an empty repertoire** creates "Variation 1" (R-111)
  and opens its variation view.
- Adding, removing, the inline remove confirmation, variation rename and
  delete (a built variation is titled by R-104), the comment field and the
  stale message behave as in S3 (states table below).

### Desktop, 1280px

```
+------------------------------------------------------------------------------+
|  MyChess          Today  Repertoires  Games                           (GN)  |
+------------------------------------------------------------------------------+
|  +--------------------------------------+  +------------------------------+ |
|  |                                      |  | [<]              Edit[o ] [:] | | header: the card's
|  |                                      |  | Sicilijos gynyba, Taimanovo   | | first rows, top level
|  |                                      |  | variantas                     | | with the board's top;
|  |              B O A R D               |  | =========------  16% learned  | | name text-lg (R-266)
|  |   --board = min(100dvh - 3rem -      |  | [Review 51]                   | | the one filled button
|  |     chrome - --bar, 46rem,           |  |                               | |
|  |     100vw - 26rem - 6rem)            |  | Sicilian Defense: Taimanov  > | | variation rows, as on
|  |   = 624px at 1280 x 800              |  | =========------               | | a phone
|  |   sticky                             |  | 64% learned · 4 due           | |
|  |                                      |  | In progress                   | |
|  |                                      |  |-------------------------------| |
|  |                                      |  | Sicilian Defense: Taimanov,   | |
|  |                                      |  | Bastrikov Variation         > | |
|  |                                      |  | 12% learned                   | |
|  |                                      |  | Finish Sicilian Defense: ...  | |
|  +--------------------------------------+  |                               | |
|  12px                                    |  |                               | |
|     (no bar surface on the list; its     |  |                               | |
|      72px are kept, the board does not   |  |                               | | card's bottom level
|      move)                               |  +------------------------------+ | with the bar's
|    <------------- 624 ---------------->  32  <------ panel 416 ------>      |
+------------------------------------------------------------------------------+

  A variation opened (panel and bar):
|  |  ...  B O A R D  ...                 |  | [<]              Edit[o ] [:] | |
|  +--------------------------------------+  | Sicilijos gynyba, Taimanovo   | |
|  +--------------------------------------+  | 5... Qc7 Perejimas ...        | | comment strip
|  | [Learn variation (12)]   [|<] [<] [>]  |  | =========------  16% learned  | |
|  +--------------------------------------+  | [Review 51]                   | |
|                                            | < All variations                | |
|  bar (R-253, R-275): Learn variation at      | Ch 1/6 · Sicilian Defense:    | | h2, wraps in full
|  its start, tonal; the steps at its end    | Taimanov                      | |
|                                            | =========------ 64% · 4 due   | |
|  unavailable:                              | 1. e4 c5 2. Nf3 e6 3. d4 cxd4 | | move list inline
|  | [Learn variation] Finish Sicilian      |  | 4. Nxd4 Nc6 ... 7. Qd2        | |
|  |  Defense: Taimanov first [|<][<][>]  |  | | 7. Qf3 Ne5 8. Qg3 (+1) ...  | |
```

In Edit mode the bar holds the typed-move field and the steps on one row,
then the builder row (Remove move, Draw), in a variation; on the list it is
empty, without a surface, and keeps the builder row's room too.

- **Grid** (`RepertoireFrame`): the board spans both rows on the left; the
  header and the panel are the right column's two rows on one card
  (the frame's card: `surface`, `shadow-card`), so the header's top is level
  with the board's (both at 80px at 1280 x 800). The header is back, Edit
  and More on one row, then the name on its own full-width row (`text-lg`
  since R-266, `text-xl` before; never clamped). The name is placed after Edit and More by CSS order
  (`lg:order-last`) while it comes after back in the page order; it is a
  heading, not focusable, so Tab order still follows the screen. The panel
  is 26rem (416px) on this page, wider than `--spacing-panel` (22.5rem), so
  the inline move list and the variation titles have room (#415).
- **Board and bar** (R-253): the frame sets `--board`,
  `min(100dvh - 3rem - shell chrome - --bar, 46rem, 100vw - 26rem - 6rem)`,
  shared by the board's cell and the **board bar** under it (as wide as
  the board, 12px under it, `p-2`). `--bar` is the bar with its gap:
  4.5rem (a 44px row, 16px of padding, 12px gap); in Edit mode 7.75rem
  (the builder row adds 3.25rem), through `data-building` on the frame,
  whether the open view shows a builder row or not, so the board is
  smaller only in Edit and the same size on the list and in a variation.
  The grid is `--board + --bar + 3rem` high (R-265), so the card's
  bottom is always the bar's: the viewport less the chrome while the
  board is height-bound, less where the width term binds, leaving the
  page's colour under the grid. Measured on a dev build, 2026-11-30
  (#419, browse): **1280 x 800** board 624, card and bar both end at 776
  (Edit: board 572, both 776); **1440 x 900** 724, both 876; **1191 x
  945** 679 (width-bound), both 831, 114px of page under them; **1024 x
  768** 512 (width-bound), both 664, 104px under them. Since #425 the
  board keeps its size between the list and a variation, browse and Edit
  (checked at sign-off, 2026-12-01). The
  empty band under a width-bound grid is accepted (R-265). No width
  scrolls the page (document = viewport, 1024 to 1440, and 640 at 200%
  zoom).
- **What the bar holds** (R-275, superseding R-263): in a variation while
  browsing, **Learn variation (N)** at its start (`COMPACT_TONAL`; or,
  unavailable, the plain button with its reason beside it, which wraps
  rather than push the steps) and the steps at its end, on the bar's
  surface (`surface`, `rounded-card`, `shadow-card`); the steps alone,
  right-aligned, where there is no Learn variation. On the variation list the
  bar has no surface and nothing in it (an empty card would read as
  something missing) but keeps its height, so the card stays level with
  it. The bar no longer shows the current move and opening name
  (`BarPosition`, R-263, removed) nor "I know this" (R-274). Below `lg`
  the bar's Learn variation is `display: none` and the one under the move
  list shows.
- **The page never scrolls** (#381 part 5, Task 18): the grid is at most
  the viewport less the shell chrome high (R-265 above, rows
  `auto minmax(0, 1fr)`), and the card is exactly the board's and the
  bar's height. One block of equal height reads calmer than a short card
  floating by a tall board. A long variation list scrolls in the panel's
  scroller. Measured on a production build at 1280 x 800 and 1440 x 900:
  the document is the viewport's height on the owner's, the assigned and
  the coach's shared repertoire page (the list, a variation root, a
  commented move, the note editor open).
- **Order, every width, one DOM order:** top bar, board, the bar (on a
  desktop Learn variation, then the board row; the builder row), then the
  panel: status line, comment strip (a variation only), then the scroller
  (summary row, status strip, lead, then the variation list, or All
  variations, the heading, progress, moves, Learn variation below `lg`,
  notes). On a phone the bar sits between the board and the panel; on a
  desktop under the board, while the panel is the card's second row. On
  a desktop the move list takes the room the panel leaves (at least
  10rem) and scrolls in its own box, so selecting a move scrolls only
  that box and the comment strip above it stays in view while stepping.
  Where the rows above it leave the scroller less than that (the coach's
  note editor open at 1280 x 800), the scroller scrolls too; nothing is
  clipped.
- **640-1023px:** the phone layout (Board height above).

### The move list

```
 1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nc3 Qc7 6. Be3 a6 7. Qd2
 | 7. Qf3 Ne5 8. Qg3 (+1) 8... h5 9. Qh4 Nf6     text-sm, muted; "+1": a
 | (... 3 more)                                 folded nested run; 6 shown
 7... Nf6 8. O-O-O Bb4 9. f3 Ne5 10. Nb3 b5

 opened:
 | 7. Qf3 Ne5 8. Qg3 (Fold)                     the nested run's Fold
 | | 8. Qe2 Nf6
 | 8... h5 9. Qh4 Nf6 (Fold) 10. Qg3 Ng6 11. Qe3 the sideline's Fold, where
                                                "... 3 more" was
```

- **Inline at every width** (R-254): the main line is written as text,
  wrapping. Each run of sidelines breaks it: every alternative is a
  full-width block with a 2px guide line (`border-l-2 border-border`,
  `pl-3`), its moves inline; after the run the main line goes on in a new
  line. Indentation stops growing after three levels.
- **Sidelines are quieter than the main line** (R-260): a sideline
  block is `text-sm`; its moves `fg-muted`, the player's own moves
  semibold in `fg` at 80% (`text-fg/80`, 9.2:1 on `surface` in both
  themes, a step above `fg-muted` at 6.3 / 6.7:1); the numbers stay
  `fg-muted`. The main line keeps `text-base` and `fg`. The 80% tone is
  kept as an opacity of `fg` rather than a token of its own: it is used
  on `surface` only, and a new token would name one use (sign-off #419).
  An evaluation glyph after a move (`⩲`, `+-`, the `POSITION_GLYPHS`
  part of the SAN) is `fg-muted` in its own span (R-267), on the accent
  in the current chip's colour; the chip's name is unchanged.
- **Long sidelines are shortened** (R-261): a first-level block over 6
  half-moves shows its first 6 (nested runs among them included), then
  **... N more** (N = the half-moves hidden on that line), `aria-expanded`.
  It wears the Fold control's look (below), so the two read as one kind of
  control. Opened, it reads **Fold** in the same place, so the control
  does not move under the pointer, and the rest of the line follows it.
  A block whose hidden part holds the current move shows whole, with no
  control. The open state is kept per block and reset on a variation change.
- **Numbers, one style everywhere:** White's moves always numbered,
  Black's only at the start of a block or after sidelines ("7... Nf6").
  Moves are numbered from the variation root (a position key has no move
  counter, Q27). The number is `fg-muted` and sits close to its move
  (2px from `lg` plus the chip's own 6px padding; 2px keeps "6." off the
  current chip's accent fill, sign-off #419), while a move and the
  next number are 10px apart, so "c5 2. Nf3" groups as pairs.
- **Folding** (R-255, R-262): first-level sidelines always show. A run
  nested inside a sideline shows as a badge, **+N** (N = the lines it
  holds; `text-xs` `fg-muted` in a `sunken` pill, 5.3 / 7.7:1), right
  after its move with the row's gap taken back (`-ml-1`), named "N more
  lines", `aria-expanded`. The badge's target is 44x44 on a phone (the
  pill at its start, so it stays by its move) and 25x28 from `lg`. A
  click opens it and the control reads **Fold**, before the opened
  blocks: `text-sm fg-muted` in a 1px `border` outline (`border-strong`
  on hover), a 28px pill from `lg`, a 44px `rounded-control` button on
  a phone. A run
  holding the current move opens by itself (no Fold then, so the current
  move is never hidden). The open runs are kept per run while the variation
  is shown and reset on a variation change.
- **Chips:** compact (28px) from `lg`, `min-h-touch` on a phone; own-side
  moves (Answers) semibold; the current chip `bg-accent text-accent-fg`,
  `aria-current`; a comment glyph, a lock (own note) or pen (coach's note)
  glyph, `aria-hidden`, with the meaning in the accessible name ("5... Qc7,
  has a comment"); a transposition's two arrows and "transposes".
- **Selecting a move scrolls only the panel** (`block: 'nearest'` on the
  panel's scroller), never the page; on a phone the pinned comment strip
  stays in view.
- Empty variation: "No moves yet" (browse) or "Play the first move on the
  board" (builder).

### The promotion choice

Four 56x56 piece buttons and Cancel replace the board row (both widths),
`role="group"` "Promote to"; focus to the queen; Escape cancels. Nothing
over the board.

### States

| State | Board | Panel |
| --- | --- | --- |
| **Loading** (`loading.tsx`, the same grid) | the board frame, squares and no pieces | skeleton header and lines (`sunken`); after about 1s "Loading" (`animate-reveal-late`) |
| **Not found** | none | the 404: "This repertoire does not exist or is not yours", one text for both cases |
| **Variation list** (opening the page) | the first variation's root; takes no move | the summary, then the variation rows; no row current until a variation has been opened |
| **Empty repertoire** | start position, movable in builder | the empty message and Add from PGN (above) |
| **Empty variation** | the variation root | "No moves yet" / "Play the first move on the board" |
| **Saving** | not movable | after about 1s "Saving" in the status line |
| **Refusal** | piece goes back | the status line in `error`; the board keeps focus |
| **Not in the repertoire** (browse) | piece goes back | "This move is not in the variation. Turn on Edit to add it." |
| **Stale version** | not movable | the status line with Reload; edit controls disabled; focus to Reload |
| **Variation in progress** (R-270) | as browse | its row says "In progress", every other row "Finish <title> first"; an open other variation's Learn variation is unavailable with that reason |
| **Today's variations used** (R-269) | as browse | the summary's limit line, once; an open variation's Learn variation is unavailable, "No variations left today"; the variation in progress can still continue |
| **Paused** (assigned) | as browse | the Paused pill in the status strip; no Review and no Learn variation; the rows keep their standing (R-228), no learn notes |
| **Failed request** | as before | "That did not work. Try again."; the field keeps its text |

### Keyboard and screen readers

- **One order at every width** (the DOM order is the visual order, WCAG
  2.4.3): [the shell's links on a desktop], back, Edit, More, board, then
  in a variation [browsing from `lg`: Learn variation], [in Edit: move field,
  submit, from `lg` or once Type opened them], start, back, forward, [in
  Edit below `lg`: Type], [builder row], [status action], comment strip's
  More, Review (or the coach's Progress), the limit line's link, then the
  variation rows (in Edit each row's Rename and Delete, then Add variation),
  or All variations, moves with the "+N" and "... N more" controls, [below
  `lg`: Learn variation], note.
- **Between the views:** opening a variation moves focus to its heading
  (the h2, so a screen reader hears "Ch 2/6 · <title>"); All variations
  returns focus to that variation's row in the list, now marked current.
  A row is named by its title and described by its standing and its
  learn note; an unavailable Learn variation is described by its reason.
- The board is one tab stop (`role="application"`, "Chess board, <name>,
  <variation>"): arrows move the `board-focus` cursor, Enter or Space picks up
  and drops, Escape cancels; announcements as in `training-screen.md`.
  Focus moves only to an inline confirmation's Cancel, the promotion queen,
  Reload, the variation heading and row (above), and back to a rename's or
  confirmation's trigger when it closes.
- Every focusable shows the 2px `focus` outline.

## 3. The Repertoire screen (`/repertoires/[id]/manage`, `/repertoires/assigned/[id]/manage`)

Opened from the page's More button (R-226). A page under the repertoire:
`PageHeader` (back to the repertoire, the name as h1, wrapping in full),
one column in `CONTENT`, sections as `SECTION` cards from `sm` (rules
between them on a phone).

### Phone, 390px, own repertoire (a coach's, assigned)

```
+--------------------------------------+
| [<] Karo-Kan gynyba:            (RV) |
|     pagrindai                        |
|--------------------------------------|
| Repertoire                           |  SECTION_TITLE
| [Rename] [Download PGN]              |  SECONDARY, wrap
| [Add from PGN]                       |
|--------------------------------------|
| Share with a coach                   |  players' own repertoires:
| The coaches you tick see ...         |  checkboxes, Save, status as
| [x] Rimantas Vaitkus                 |  plain text ("Shared with 1
| [Save]   Shared with 1 coach         |  coach")
|--------------------------------------|
| Assigned to                          |  coach: one row per assignment
| Sestadienio grupe                    |  a group: its name semibold,
| 3 players · deadline Dec 20 [Change] |  one Change (deadline / clear /
|  | Dovydas Jankauskas                |  unassign inline, for the group);
|  | ===========-------                |  its members' progress rows under
|  | New · 43 moves                    |  it, border-l; a fork: Own copy,
|  | Gabija Navickaite ...             |  no % (R-155)
| Rokas Petrauskas                     |  a single player: name, bar and
| ======------  12% learned  [Change]  |  line (R-177), Change
| Assign to players                    |  text-base semibold subheading;
|                                      |  the assign form under the rows
| Assign to [Choose a player or a gr v]|
| Deadline (optional) [mm/dd/yyyy]     |
| [Assign]                             |
|--------------------------------------|  DANGER_SECTION: error rule /
| Delete repertoire                    |  edge, error-tone title
| [Delete]                             |  two steps, inline
+--------------------------------------+
```

### Phone, 390px, assigned repertoire

```
| [<] Karo-Kan gynyba: pagrindai       |
| Pause                                |  each section: title, one muted
| Stops new moves and reviews from     |  line saying what it does, the
| this repertoire until you resume.    |  button
| [Pause]                              |  Resume when paused
| Download PGN                         |
| Your coach's moves and comments ...  |
| [Download PGN]                       |
| Make my own copy                     |
| A copy you can change; your          |
| progress comes with it.              |
| [Make my own copy]                   |  ?fork=1 opens the question:
|  Make your own copy of "..."? ...    |  [Make my copy] PRIMARY,
|  [Make my copy] [Cancel]             |  [Cancel] SECONDARY
```

### Desktop, 1280px

The same sections as cards in `CONTENT` (1040px); an assignment row puts
the name (a group: its name, then "N players · due <date>") on the left and
**Change** on the right; a player's bar and its line sit on the right of
the player's row.

- **Delete:** the confirmation, "Delete <name>? Its variations, moves,
  comments and your notes on it will be deleted. This cannot be undone.",
  with **Delete permanently** (`DANGER_BUTTON`) and Cancel, inline in the
  danger section; focus to Cancel; success lands on My repertoires with its
  status line.
- Outcomes and refusals use the screen's `StatusLine`.
- **Group assignments** are one row with one **Change**, whose inline form
  changes the whole group, and the members' progress rows under it
  (resolved after the 2026-11-26 sign-off).

## 4. PGN import (`/repertoires/import`)

One column of numbered steps, no board. A finished step collapses to one
line with **Change**. Opened from a repertoire (`?i=<id>`), the side is
fixed and "Add to <name>" is preselected.

### Phone, 390px

```
+--------------------------------------+
| [<] Import PGN                  (GN) |
| Up to 2 MB and 200 games.            |
|--------------------------------------|
| 1 PGN and side                       |  step 1 open
|  +- - - - - - - - - - - - - - - - +  |  dashed border-strong zone
|  |      [ Choose PGN file ]       |  |
|  +- - - - - - - - - - - - - - - - +  |
|  Or paste PGN [__________________]   |
|  Side [(o) White] [( ) Black]        |
|  [       Show what is inside       ] |  PRIMARY, full width
+--------------------------------------+
```

After the preview:

```
| 1 taimanov.pgn · Black     [Change]  |  collapsed
|--------------------------------------|
| 2 What the file holds                |  focus to this heading
| 6 variations · 13 lines · 123 moves ·  |  one plain fg-muted line
| 1 transposition                      |  (no tiles, no positions)
| Variations                             |
|  1. Sicilian Defense: Taimanov ...   |  full titles (R-158)
| [ All 6 games are valid ]            |  success-subtle; or Skipped
|--------------------------------------|  games (N) in error-subtle
| 3 Where to                           |
| ((o) New repertoire                 )|  radio cards
|     Name [persona-taimanov       ]   |  prefilled (below)
| (( ) Add to an existing one         )|
|     Repertoire [Sicilijos ...     v] |
|     Adds 2 variations and 41 moves to  |
|     Sicilijos gynyba, ...            |
+--------------------------------------+
| [             Import               ] |  sticky bar (phone only)
+--------------------------------------+
```

### Desktop, 1280px

```
|  [<] Import PGN                                                       |
|  Up to 2 MB and 200 games.                                            |
|  1 taimanov.pgn · Black                                    [Change]   |
|  +------------------------------------------+ +---------------------+ |
|  | 2 What the file holds                    | | 3 Where to          | |
|  | 6 variations · 13 lines · 123 moves · ...  | | (o) New repertoire  | |
|  | Variations                                 | |     Name [_______]  | |
|  |  1. ...                                  | | ( ) Add to existing | |
|  | [All 6 games are valid]                  | | [      Import     ] | |
|  +------------------------------------------+ +---------------------+ |
```

- **Stats:** one plain line, "6 variations · 13 lines · 123 moves · 1
  transposition"; a zero count is left out.
- **Name prefill:** the Event tag when every game shares one (blank or "?"
  is none), else the file name without its extension, cut to the name
  maximum; it replaces the field only while the field still holds the last
  suggestion, so a typed name is never overwritten.
- **Add to an existing one:** step 2 shows the merged summary against the
  chosen repertoire: its list is headed **Variations it adds** (only the new
  ones, full titles) instead of Variations, then skipped games with second
  answers (R-54); step 3 says "Adds N variations and M moves to <name>". When
  nothing would be added, an `error-subtle` line says "Nothing new to add
  from this file: ..." and Import is disabled.
- **Disabled primary:** `fg-muted` on `sunken` at full opacity (5.34:1
  light, 7.66:1 dark), `cursor-not-allowed`: it reads as off, and a pending
  label ("Importing") keeps 4.5:1.
- Kept from S3: side detection (R-214: "Most games were skipped as second
  answers. Did you mean Black?" with Preview as Black), the sticky Import bar
  on a phone, renamed variations (R-159), annotations added to existing moves,
  "Show all N" past ten items.

### States and refusals

| State | Shown |
| --- | --- |
| **Reading / previewing** | the step's button disabled, its label kept; after about 1s "Reading the file" |
| **Refused file** | step 1 stays open, the file stays chosen, the status line names the limit (2 MB, 200 games, nesting 64, no valid game) |
| **Nothing of the side** | "Add to an existing one" disabled with its reason |
| **Nothing to add** | the `error-subtle` line; Import disabled |
| **Updating** (target changed) | step 2 dimmed, `aria-busy`, "Updating" |
| **Stale target** | the status line with Preview again |
| **Done** | the repertoire opens on its first new variation |

### Keyboard and screen readers

- Tab order is the visual order: step 1 (file, paste, side, submit), step
  2's disclosures, step 3 (choice, name or select), Import.
- After a preview focus moves to the step 2 heading; after Change, to the
  file input. The stats line is one text run.

## Board styling (all screens with a board)

Chessground's `chessground.base.css` lays the board out and
`chessground.cburnett.css` provides the pieces; `chessground.brown.css` is
**not** imported. `apps/web/src/app/board/board.css` colours the same
selectors with tokens (plan Task 13):

| Board element | chessground selector | Token |
| --- | --- | --- |
| Light / dark squares | `cg-board` background (a8 and h1 light) | `board-light`, `board-dark` |
| Last move | `square.last-move` | `board-last-move` |
| Selected piece; draw mode's first square | `square.selected` | `board-selected` |
| Legal destination (dot), capture (ring) | `square.move-dest`, `square.move-dest.oc` | `board-target` |
| King in check | `square.check` | `board-check` |
| Keyboard cursor | `square.cursor` (`highlight.custom`) | `board-focus`, inset 3px |
| Coordinates | `coords` (`coord-light` / `coord-dark`) | `board-coord-on-light` (`#7a5232`) / `board-coord-on-dark` (`#ffffff`), bold, 0.875rem, 1rem from `lg` (R-267, #419; every board, the training board too) |
| Arrows and circles: green, red, yellow, blue | `drawable.brushes` `g`, `r`, `y`, `b` | `board-mark-green`, `board-mark-red`, `board-mark-yellow`, `board-mark-blue` (to be added, below) |

- **Arrow and circle colours.** Chessground sets the brush colour as an SVG
  `stroke` / `fill` attribute and adds no class, so CSS cannot reach it
  cleanly. The board component reads the four mark tokens once at mount
  (`getComputedStyle(host).getPropertyValue('--color-board-mark-green')`,
  ...) and passes them as `drawable.brushes` for the keys `g`, `r`, `y`,
  `b` (opacity 1, line width 10, chessground's own), replacing the defaults.
  The tokens are therefore plain colours, not `light-dark()` pairs (as every
  board overlay already is), and the Learn pass `board-arrow` stays separate.
- **Mark tokens** (in `tokens.css`):

  | Token | Value | Contrast on light square, light / dark theme | On dark square |
  | --- | --- | --- | --- |
  | `--color-board-mark-green` | `#15781b` | 4.1 / 3.3 | 1.8 / 1.5 |
  | `--color-board-mark-red` | `#882020` | 6.7 / 5.4 | 2.9 / 2.4 |
  | `--color-board-mark-yellow` | `#e68f00` | 1.8 / 1.5 | 1.2 / 1.5 |
  | `--color-board-mark-blue` | `#003088` | 8.6 / 6.9 | 3.8 / 3.1 |

  These are the colours players know from lichess and from `[%cal]` / `[%csl]`
  PGN, kept on purpose. An arrow always crosses light squares, where green,
  red and blue reach 3:1; yellow does not and dark squares mostly do not.
  As with coordinates, the marks are supplementary: the panel carries the
  same marks as text for screen readers, and the move itself is in the
  move list.
- **Board tokens are `@theme static`.** Tailwind 4.3.3 emits only the theme
  variables a utility class uses (checked on a production build: no
  `--color-board-*` variable reached the CSS). The board group is read from
  `board.css` and from script, never through a utility, so `tokens.css`
  keeps it in its own `@theme static` block, which always emits every
  variable. Do not move board tokens back into the main `@theme` block.
- **Motion:** piece animation `duration-move` (200ms). Chessground animates
  in script, so the global reduced-motion CSS does not reach it: the board
  passes `animation.enabled: false` when `prefers-reduced-motion: reduce`
  matches.
- **Shape:** full-bleed with radius 0 on the phone; `rounded-board` on
  desktop. The board never dims except in states that say so (none on these
  screens).
- **Dark theme:** the square tokens are already dimmer; the mark colours do
  not change with the theme.

## Sign-off checklist (Task 23)

At 390px and 1280px, LT and EN, light and dark: the list (with items and
empty), the repertoire page in browse, builder, draw mode, the removal
confirmation, the promotion choice and the stale message, and the import
flow (file step, summary with a skipped game, add to existing with the
merged summary, a refused file). Plus a keyboard pass (board cursor, typed
move, panel order, draw mode by keyboard), a 200% zoom check, and the board
at 320px (40px squares, tap-tap still works).

## Decided after the first draft (owner, 2026-10-18)

1. **First move in an empty repertoire** creates "Variation 1" on its own
   (R-111; Empty repertoire state and Builder, above).
2. **Variation intros** stay read-only in S3 (R-112).

## Decided at the built-screen review (ux-designer, 2026-10-18)

Design decisions only; no product rule changes. Superseded by #381 part 4
(2026-11-26): 3 and 4 (the actions moved to the Repertoire screen,
R-226) and 5 (the Edit switch shows its word at every width).

1. **Panel order** is one DOM order at both widths (desktop section above).
2. **Status line** sits under the board row and the builder row, outside the
   scrolling panel, at both widths: a refusal stays in view however far the
   panel has scrolled, and its place in Tab order is where it is seen.
3. **Repertoire actions render twice** (header from `lg`, panel below it),
   one of them `display: none`. Accepted: the hidden copy is out of the
   accessibility tree and Tab order, and choosing in script would flash on
   hydration.
4. **Desktop rename** replaces the h1 with the name field, Save and Cancel;
   the actions row hides meanwhile; focus returns to Rename on close.
   "Saved" shows under the actions.
5. **Mode switch on the phone** shows a pencil and the switch; the label is
   the accessible name only (`max-sm:sr-only`). "Kūrimo režimas" beside the
   switch left the repertoire name about 12 characters in the top bar. From
   `sm` the label shows, and on desktop the switch sits at the header's
   right end.
6. **Draw hint** stays in the builder row, in the fixed region, not in the
   scrolling panel: while drawing the player looks at the board, and a hint
   at the top of a scrolled panel would be out of view.
7. **Move list:** a move number and its move wrap as one (`whitespace-nowrap`
   pair), so "6." never ends a line alone. Since #415 this holds for the
   whole list, which is inline at every width (R-254, "The move list").
8. **Switching mode** clears the status line (its message was about the
   other mode), except the stale message.
9. **Side headings** in Mano repertuarai show a king glyph (inline SVG,
   `piece-*` tokens, `aria-hidden`).

> Note (2026-11-25): Lithuanian language support was dropped (R-217, #378). References here to Lithuanian copy, `glossary-lt.md`, the i18n-content role or R-180 are historical.
