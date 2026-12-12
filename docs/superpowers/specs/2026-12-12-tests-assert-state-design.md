# Tests assert state, not Tailwind classes - design

Issue: #461. The apps/web tests read Tailwind class names to check state
(due, error, primary, learned, current), so every restyle breaks them:
R-219 (the calm style), R-220 (the Ocean colours) and R-281 (the green
progress bars) each touched many tests for no behaviour change. No product
rule changes and nothing visible changes. Components change only by gaining
attributes.

## The rule

A test asserts state through a role, an ARIA attribute or a `data-*`
attribute. It reads a class only when:

- **(b) a ruling fixes the layout**: the test name, or its `describe`,
  cites the ruling (for example "R-254", "R-265");
- **(b') dropped by the owner (2026-12-12).** It kept classes an
  accessibility rule needed: a 44px touch target, `sr-only` text, 4.5:1
  contrast, forced-colors, DOM order against CSS `order` (WCAG 2.4.3), a
  non-colour cue (WCAG 1.4.1), one layout read at a time (WCAG 1.3.1).
  Those class checks are gone; see "Accessibility checks dropped" below;
- **(d) it compares with a shared style constant** (`PRIMARY_BUTTON`,
  `SECONDARY_BUTTON`, `DANGER_OUTLINE_BUTTON`, `QUIET_BUTTON`,
  `QUIET_ACTION`, `COMPACT_TONAL`, `COMPACT_PRIMARY`, `HERO_PRIMARY_BUTTON`,
  `BACK_BUTTON`, `CARD`, `FRAME_*`) or checks that a `className` prop
  passes through (LogoMark, LineIcon, BoardThumbnail). A restyle edits the
  constant, not the test;
- **(e) the class is not Tailwind**: chessground's `cg-wrap` and
  `piece.<colour>.<role>`, `.board-thumb`, the SVG `badge` classes read by
  `board.css`, `inter-variable` (R-219).

Anything else that read a class either became a state check (a) or was
deleted as pure styling (c).

## The attributes

Where the component chose the class from a key, it now writes the class
and the attribute from that one key (`className={TONES[tone]}
data-tone={tone}`), so the two cannot drift apart.

| Attribute | Values | On |
| --- | --- | --- |
| `data-tone` | `overdue`, `neutral`, `done`, `mastered`, `updated` | Pill, assignment badges, the paused pill |
| `data-tone` | `due`, `neutral`, `error`, `info`, `success` | status lines, deadline, due counts, needs-attention rows, settings danger label |
| `data-tone` | `hero`, `plain` | the training empty panel |
| `data-variant` | `primary`, `secondary`, `danger`, `dangerRow`, `quiet`, `tonal` | PendingButton (new optional `variant` prop), ConfirmedAction, GoToday, DeleteAccountControl, InviteSheet create, DoneSummary steps |
| `data-state` | `learned`, `skipped`, `due` | state-bar segments, learned bar |
| `data-state` | `current` | the current variation row |
| `data-state` | `clamped`, `expanded` | the comment strip text |
| `data-state` | `current`, `beside` | the settings list row that is open |
| `data-outcome` | `win`, `draw`, `loss`, `unknown` | outcome badge, games list rows, opponent score tags |
| `data-side` | `own`, `theirs` | move chips |
| `data-move-number` | (present) | the move number in a chip |
| `data-page` | `tab`, `inner` | the shell top bar |
| `data-panel-basis` | `standard`, `noteStrip` | the repertoire frame's panel cell |

Mutation strength: each attribute takes a distinct value for every case the
old class distinguished, and the tests are `it.each` over every value where
the old test was.

## Counts

Counted by a script that finds every `expect` statement reading `className`,
`classList`, `class=`, a class selector or a class helper.

| | Before | After | After the (b') drop |
| --- | --- | --- | --- |
| Class-reading assertions | 343 in 78 files | 111 in 42 files | 81 in 33 files |
| (b) layout fixed by a ruling | | 46 | 46 |
| (b') accessibility, CSS only | | 24 | 0 (owner, 2026-12-12) |
| (d) shared constant or `className` pass-through | | 30 | 30 |
| (e) not a Tailwind class | | 10 | 10 |
| CSS-only behaviour (`animate-reveal-late`) | | 1 | 1 |
| Assertions on the new `data-*` attributes | 10 | 113 | 113 |

The (b') drop removed 30 class-reading `expect` statements by a recount,
not the 24 the first count put in (b'): 25 in component tests (with the
`sr-only` in the `repertoire-shell` announcement selector) and five in
`buttons.test.ts`, whose `describe` cited `docs/design/README.md`
accessibility. 111 - 30 = 81.

Of the 232 class reads that went, 103 became `data-*` checks (a), a few
became role checks (side field radios, theme switch `checked`, players list
and repertoire card text), and the rest were deleted as styling (c):
colours, sizes, gaps, borders, shadows, the `md:` layouts, the frame's
height budget, the sheet's shape. The script also counts three statements
that do not read a class (they follow a line that does).

## Kept for a ruling (b)

R-240 (move entry, hidden below `lg`), R-253 and R-265 and R-275
(repertoire frame and loading shell), R-254, R-260, R-262, R-267 (move
list), R-256, R-266, R-272 (summary line, standing line), R-264 and R-275
(one filled button; Learn variation's place), R-298 (advantage bar).

## Accessibility checks dropped (b')

The owner dropped them on 2026-12-12: no ruling stood behind them, only
`docs/design/README.md` and WCAG. A test that asserted only the class was
deleted; a test that also checked something real (text, roles, ARIA, DOM
order without reading classes) kept that part and lost the accessibility
citation from its name.

- Deleted: `buttons.test.ts` (touch targets, disabled and unavailable
  fades); the forced-colors segment (`side-filter`); the 4.5:1 next-review
  colour (`training-screen`); one layout at a time, WCAG 1.3.1
  (`drill-panel`); the touch targets in `progress-view`, `progress-grid`,
  `move-list` (chips) and `today-hero`; the comment strip's CSS `order`
  (`comment-strip`); the current tab's shape, WCAG 1.4.1 (`tab-nav`).
- Trimmed: `sr-only` in `training-frame`, `drill-panel` and `today-view`
  and in the `repertoire-shell` announcement selector; `min-h-touch` in
  `coach-note-strip`; the `contents`/`lg:order-` checks in the
  `repertoire-shell` strip test, which keeps its DOM place check.

## For the owner

- (d) comparisons against style constants are kept; they do not break on a
  restyle but do check styling.
- Layout tests that no ruling fixes were deleted (the frame's height
  budget, the `md:` layouts, the bottom sheet).
- `slow-status` keeps `animate-reveal-late`: the late reveal exists only in
  CSS.

E2E specs are unchanged: they read only `.board-thumb`.
