# Repertoire page: tidy the desktop layout (Option A)

Issue #415. Rulings R-253 to R-256 (owner, 2026-11-30). The owner picked
Option A from three mockups (current, A tidy two columns, B three-column
study, C next moves); B and C are not built.

## Problem

At 1280x800 the step buttons sit at the top of the panel, far from the
board; the move list mixes a two-column main line with inline variations
nested three deep and two numbering styles; the share learned and the
daily-limit sentence are loose grey text; "I know this" sits at the
bottom of the panel; the chapter name is cut off; the board leaves empty
room below it while the move list scrolls in a small box.

## Design

### 1. Bar under the board (R-253, `lg` only)

- The frame gets a **board bar** cell: on `lg` it is in the board's
  column, directly under the board, as wide as the board, on the page's
  surface (`bg-surface rounded-card shadow-card`, `p-2`, `mt-3`).
- It holds, in this order: the board row (start, back, forward; in Edit
  mode the typed-move field as today), then while browsing a player who
  trains it **"I know this"** at the row's end. In Edit mode the builder
  row (Remove move, Draw) follows the board row in the bar.
- "I know this" in the bar opens its choices (move, line, chapter, with
  counts, R-227/R-147 unchanged) in a popover that opens **upward** from
  the button, anchored right, over the board's lower part; Escape and a
  click outside close it; focus goes to the first choice and back to the
  button on close. The confirmation flow is the existing `KnowChoice`.
- The board's width on `lg` subtracts the bar: the height term becomes
  `100dvh - 3rem - shell chrome - bar` (bar = 44px row + 16px padding +
  12px gap = 4.5rem; in Edit mode the builder row adds 3.25rem: use the
  larger budget only in Edit mode via a data attribute on the frame).
  The page still never scrolls (Task 18); at 1024x768 nothing scrolls
  sideways.
- **Below `lg` nothing moves.** The DOM keeps one order: the bar's cell
  comes right after the board's cell, which is already where the board
  row sits on a phone (top bar, board, board row, builder row, panel).
  The panel cell's phone basis drops the board row's 60px accordingly so
  the phone height budget is identical (`standard` 16.5rem -> board row
  outside + 12.75rem panel; check with the same numbers as the spec's
  Board height section).
- On a phone, "I know this" stays under the move list (Train here), as
  today. It renders twice with the other copy `display: none` per width,
  as the repertoire actions already do (design doc, decision 3).

### 2. Inline move list (R-254, every width)

- The main line is written inline, wrapping: `1. e4 e6 2. d4 d5 ...`.
  Each run of variations breaks the line: every alternative is a
  full-width block with a 2px left guide line (`border-l-2 border-border`,
  `pl-3`), written inline; after the run the main line goes on in a new
  line with its number where Black moves first (`5... Nfd7`). This is
  what `lineTokens` already produces; `rowsOf` and `MovesRow` go.
- Numbers: White's moves always numbered, Black's only at the start of
  a block or after variations (`numbered`, unchanged). One style
  everywhere.
- Chips keep their sizes (44px phone, 28px desktop), weights (player
  moves semibold), glyphs and accessible names.

### 3. Folding (R-255, every width)

- First-level variations (alternatives to a main-line move) always show.
- A variation run nested inside a variation shows as one chip
  **"+N lines"** (N = the lines it holds: leaf count of those blocks) in
  place of the blocks, an `aria-expanded` button; a click opens it (and
  the chip becomes "Fold", or the blocks just show with a small fold
  control at their start: implementer's choice, tested).
- A folded run whose blocks contain the current move opens by itself, so
  the current move is always visible (and `revealInScroller` still runs).
- Open/closed state is per run (key: the path to its first move), kept
  in component state; it resets on chapter change.

### 4. Summary and chapter line (R-256, `lg` only)

- The share learned shows with its bar (`StandingLine bar`) on `lg`.
- The daily-limit sentence becomes one short line on `lg`:
  "Today's {count} new moves are done." followed by the settings link
  "Change"; the phone keeps today's sentence. New catalogue keys.
- The closed chapter line wraps in full on `lg` instead of truncating
  (owner, 2026-11-30: chapter titles are never clamped, R-158).
- The daily-limit line at a limit of 0 reads "Review only: no new moves."

### 5. Panel width

- On the repertoire page only, the desktop panel is 26rem (416px) instead
  of `--spacing-panel` (22.5rem), so the inline move list and the chapter
  name have room. The board formula's `100vw - panel - 6rem` term uses
  the same width.

## Out of scope

The phone layout (beyond the move list), the training screen (its drill
panel has its own move list), Option B and C.

## Docs

`docs/design/repertoire-screen.md`: desktop sketch, the panel-order
paragraph, "The move list" section and decision 7, plus the folding
rule. `docs/owner-rulings.md`: R-253 to R-256 (done).
