# Calm focus restyle (#493)

Ruling R-311. Source: the #491 review (direction A "Calm focus", with C's
progress bars and forecast) and its design canvas. Every screen keeps the
constraints listed in section 3 of that review; only what this spec names
changes.

## 1. Tokens and type (`apps/web/src/app/tokens.css`, `fonts.ts`)

Neutrals move to A's values; brand, states and board are unchanged.

| Token | Light | Dark |
| --- | --- | --- |
| bg | `#f6f7f9` | `#0e1116` |
| surface | `#ffffff` | `#161a21` |
| sunken | `#eceef2` | `#0a0c10` |
| border | `#d5dae2` | `#2c323d` |
| border-strong | `#7c8494` | `#6b7385` |
| fg | `#12161f` | `#e8eaef` |
| fg-muted | `#586173` | `#9ba3b2` |
| accent-subtle | `#e3f1ea` | `#12291f` |

`tokens.test.ts` keeps every pair passing; if a value fails, adjust the
value, never the test.

- Fonts, self-hosted by `next/font/google` as Inter is now: **Inter Tight**
  (600, 700) as `--font-display` for page and section titles and the hero
  number; **JetBrains Mono** (500) replacing the system stack first in
  `--font-mono`, for move lists, counters ("3 / 20") and percentages.
- Scale: add `--text-hero: 3rem` (48px, line-height 1) for the one hero
  number. Radii: control 10px, card 12px.

## 2. Today's hero (`app/today/today-hero.tsx`)

- A `surface` card with `card-edge` and `shadow-card`, not `bg-accent`.
  h2 "Today's review" stays (R-148), as a small muted label.
- State `due`: the count at `text-hero` in Inter Tight, tabular, with
  "reviews · about N min" beside it on the baseline; one filled Start
  review (full width on a phone). The secondary Learn stays a quiet
  button when there is no hold.
- One muted line under the button joins the facts that apply, separated
  by " · ": the backlog (R-302), "New variations on hold" with **Learn
  anyway** as an accent link (R-302), and the pace (R-301). The pace chip
  goes. Other states keep their current text and buttons in the new card.
- **Forecast (R-311 part 3):** in states `due` and `done` when the player
  has Reviews, seven columns for today and the next six days, heights
  proportional to the largest day, amber (`due`) except today in
  `learned`, each labelled "Sun · 24" under it (short weekday in the
  player's time zone, today as "Today"). On a phone it sits under the
  muted line; from `md` it sits right of the count and button, separated
  by a border. It is decorative plus a visually hidden list of the seven
  days with counts for screen readers. The numbers come from
  `forecast()` in `@mychess/chess` (as the done screen, R-303) over the
  account's Reviews and its budget, computed in the server's Today
  summary (`server/training.ts`), so it is the same model the done screen
  uses.

## 3. Repertoire rows (`app/repertoire-card/*`, `standing-line.tsx`)

The shared card (R-244) becomes a flat row; Today and My repertoires both
use it.

- No card per repertoire: rows in one `surface` container per section,
  divided by `border` hairlines, 12px vertical padding.
- 40px thumbnail (`BoardThumbnail`, R-241 content unchanged).
- Line 1: the name (one line, ellipsis; the full name stays in title and
  accessible name), then the tag and assignment badges as **neutral
  outline tags** (`border` edge, `fg-muted` text); Overdue keeps `error`
  text and edge.
- Line 2: the meta facts on one muted line.
- **Progress (R-311 part 1):** the four-state bar (learned, skipped, due,
  to learn, R-151/R-281) at full row width, 8px tall, with the learned %
  in mono at its right, and the counts under it ("20 learned · 51 due · 54
  to learn"). Mastered keeps its success pill (R-178) instead of the
  counts. The bar stays decorative; the counts carry the values.
- The action (Review N / Learn 1 variation) is a compact tonal button at
  the row's right edge, vertically centred; under `sm` it may wrap under
  the text. The stretched name link still opens the repertoire.
- My repertoires: one column at every width, `max-w-[720px]` (R-249
  reversed). Groups (R-257) stay as headings over their row container.
- Page titles never wrap on a phone: the actions move under the title
  when they do not fit (finding 13).

## 4. Training (`app/training/*`)

- **Session bar (R-311 part 2):** the header's 6px track becomes a row of
  segments, one per move of the session total (R-223), 8px tall with a
  2px gap: finished moves `learned`, the current one `surface` with a 2px
  inset `learned` ring, the rest `border`. Above 40 moves the gap drops to
  1px; above 60 the bar is one continuous track filled to the finished
  share (lead's choice, open to a veto). The counter "3 / 20" stays, in
  mono. The progressbar role and its value text stay.
- Header: the session name, then the repertoire with the side and the
  variation's opening name in full on a second line (two-line clamp,
  no truncation of the opening name to one line).
- Panel: "Your move" at 20px semibold with the side dot. Hint becomes a
  quiet text button with a lightbulb icon. End session stays at the
  bottom.
- Desktop move list: a two-column grid (number, White, Black) in mono,
  the current move on an `accent-subtle` chip.

## 5. Coach dashboard (`app/coach/*`)

The student rows' 64px bar becomes the full-width four-state bar of
section 3 with the counts under it (R-311 part 1, finding 11).

## 6. Shell

- Phone tab bar: one active indicator, the accent icon and label; the top
  edge line goes (finding 14).

## Slices

1. Tokens, fonts, shell indicator, page headers.
2. Repertoire rows and My repertoires single column; coach rows.
3. Today hero and forecast (server summary gains `forecast`).
4. Training header, session bar, panel and move list.

Each slice: tests with the change, static gate and the web tests,
screenshots at 390 and 1280 in light and dark for the owner, then push.
