# Repertoire page: clearer move list, informative board bar, one main action

Issue #419. Rulings R-260 to R-267 (owner, 2026-11-30, from the mock-up
https://claude.ai/artifact/PW8aRqa8bBBfXP9uqeC8sB). Follows #415 (spec
`2026-11-30-repertoire-view-tidy-design.md`).

## The rulings applied

R-260 muted variations, R-261 long first-level variations shortened,
R-262 "+N" badge, R-263 current move and opening in the desktop bar,
R-264 one filled button, R-265 panel card level with the bar, R-266
compact desktop header, R-267 polish. Mock-up item 5 (the current move's
comment) is already the comment strip; nothing to build.

## Lead decisions

- **R-264, which button is filled:** the first train link shown, Review N
  when there are due moves, else Learn N today; the other stays tonal.
  Learn this line / chapter use the text-link look (`TEXT_LINK`), still
  with their counts, under the move list at every width.
- **R-261, counting:** 6 chips (half-moves) of the variation's own line,
  not counting its nested runs; the "... N more" button's N is the
  half-moves hidden on that line (nested runs inside the hidden part
  fold with it). Open state per variation, keyed like runs, reset on
  chapter change. A variation of 7 half-moves shows 6 and "... 1 more"
  (no special case).
- **R-263, the opening:** `classifyKeys` over the position keys along the
  current path (each move's `from`, then the current position), so a
  transposition is named. Shown as "D61 · name" (ECO code and English
  name, as elsewhere). At the root: the chapter's start, no move label;
  no name found: the move label alone. `lg` only; the phone's board row
  keeps the steps alone (R-253 left it unchanged). Not in Edit mode
  (the bar holds the typed-move field there).
- **R-265:** the desktop grid's height is `--board + --bar + 3rem`
  instead of the viewport less the chrome: equal when the board is
  height-bound, shorter when it is width-bound, so the card's bottom is
  the bar's.
- **R-266:** the title is `lg:text-lg` (was `lg:text-xl`); the learned bar
  is full width on `lg` with "N% learned" on the bar's row, the train
  links on their own row under it.
- **R-267:** the evaluation glyphs (the `POSITION_GLYPHS` part of
  `annotatedSan`) render in `text-fg-muted` in a separate span; the chip's
  accessible name is unchanged. Thin scrollbar (`scrollbar-width: thin`,
  border colour) on the move list box. Board coordinates one step larger;
  this also changes the training board, accepted.

## Design

### Move list (every width)

- Main-line stretches keep `text-base` and `text-fg`. Variation blocks:
  `text-sm`, moves `text-fg-muted`, player moves semibold in a muted
  strong tone; numbers stay muted. Chips keep their touch size on a
  phone; on `lg` a variation chip may be 24px high.
- A first-level block over 6 half-moves: its first 6 chips (with any
  nested runs among them), then a button "... {count} more" (catalogue,
  plural) with `aria-expanded`; open shows the rest and a "Fold" control
  as the run fold does. It opens by itself while the current path goes
  through a hidden move.
- A nested run's fold control is a badge `+{count}` (`text-xs`, pill,
  sunken background), right after its move with no gap before it;
  `aria-label` "{count} more lines"; opened, it reads "Fold" as today.

### Bar (desktop)

`[move label / opening name] ............ [|<] [<] [>] [I know this]`:
two lines on the left, truncating with an ellipsis (they never wrap the
bar's height), the steps and "I know this" on the right as today.

### Summary and header (desktop)

Title 18px. Row 1: the learned bar across the panel and "4% learned" at
its end. Row 2: Review / Learn (one filled). The daily-limit line as
#415.

## Testing

Unit: shortening counts and holds (`move-rows.test.ts`), opening lookup
helper if one is added. Component: muted variation class, "... N more"
open/close/auto-open, "+N" badge name, eval glyph span, primary vs tonal
train link, Learn this links' look, bar content at root / mid-line /
unnamed, frame height class. E2E: update the #415 repertoire-screen
checks; add the card-bottom-level check at 1280x800 and 1191x945.

## Done means

The issue's acceptance criteria; ux sign-off screenshots; design doc
updated.
