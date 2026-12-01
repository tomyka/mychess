# Green brand: logo and interface colour (#429, #431)

Date: 2026-12-01. Owner decision, taken from visual options in a brainstorm
session. Supersedes the Ocean colour scheme (R-220). The brand name stays
MyChess (R-170).

## Decision

- The logo is the **opening-tree M** on a **solid rounded tile**: an M drawn
  as a path of nodes (a repertoire is a position graph), white on a green
  tile, with one lighter centre node.
- The brand colour is **Lithuanian green** `#006a44`, with **yellow**
  `#fdb913` as the logo's second colour only.
- The interface follows: the blue accent becomes green, in both themes.
- Considered and not taken: a knight's-move mark, a pawn with a progress
  ring, a board-tile monogram, combining the letters M and C (no clean
  integration), hollow-node and branching variants, and navy, walnut and
  gradient colourways.

## The mark

viewBox 64 x 64.

| Part | Geometry | Colour |
| --- | --- | --- |
| Tile | `rect` 64 x 64, `rx` 14 | `#006a44` |
| M path | `polyline` 16,48 16,18 32,38 48,18 48,48; stroke 5, round caps and joins | `#ffffff` |
| Corner nodes | circles r 4.5 at the four path ends | `#ffffff` |
| Centre node | circle r 5.5 at 32,38 | `#fdb913` |

Measured: white on the tile 6.68:1; yellow on the tile 3.86:1. For sizes of
32px and below the stroke is 6 and the centre node r 6 (r 7 at 16px), as in
the approved previews, so the mark holds at favicon size.

The tile is green in both themes. The in-app mark does not switch colours
with the theme; a green tile with a white M reads on the light and the dark
page.

## Interface tokens

Light and dark values for the accent family (`apps/web/src/app/tokens.css`).
Ratios were measured against the existing surfaces (page `#f4f5f8` / `#0f1218`,
surface `#ffffff` / `#181d26`).

| Token | Light | Dark | Measured (light / dark) |
| --- | --- | --- | --- |
| `accent` | `#006a44` | `#4cc38a` | 6.68 on surface, 6.12 on page / 7.63 on surface, 8.46 on page |
| `accent-fg` (text on accent) | `#ffffff` | `#05241a` | 6.68 / 7.44 |
| `accent-subtle` | `#e1f0e9` | `#123326` | accent text on it 5.67 / 6.21 |
| `focus` | follows `accent` | follows `accent` | as accent |

- **Active tab:** underlined in `accent`, never yellow. Yellow on white is
  1.73:1, below the 3:1 a state indicator needs (WCAG 1.4.11). Yellow
  appears only inside the logo.
- **Success** is currently a green and would become indistinguishable from
  the accent. It moves to a yellow-green: `success` light `#3f6b00` (6.34:1
  on white), dark `#a8d65a` (10.0:1 on the dark surface). `success-subtle`
  gets a matching pale and deep yellow-green tint, chosen so success text on
  it stays at or above 4.5:1. `tokens.test.ts` already checks every
  state-on-subtle pair, so the gate fails on a value that does not hold. The
  success values are a judgement call and need the owner's eye on screen.
- **Board:** unchanged (walnut). `board-correct` (a translucent green square
  flash) is checked against the walnut squares when the tokens change and
  moved toward the same yellow-green if it reads as the accent.
- **Unchanged:** `error`, `due` (amber), `learned` (purple), `skipped`, all
  board and mark colours other than the check above.

## Where it lands

1. `apps/web/src/app/tokens.css` and `tokens.test.ts`: the values above; the
   test's hard-coded `#0b63c5` ratio example moves with them.
2. `apps/web/src/app/icon.svg`: replaced by the mark (it holds an old
   placeholder `#2453c4` M).
3. `apps/web/public/icons/icon-192.png`, `icon-512.png`,
   `icon-maskable-512.png`, `apps/web/src/app/apple-icon.png` and
   `favicon.ico`: regenerated from the mark. The maskable icon is full-bleed,
   with the M inside the central safe zone. A throwaway script run once
   renders them; only the outputs are committed, so there is no new
   dependency and no gate-config edit.
4. `apps/web/src/app/manifest.ts`: `ACCENT` becomes `#006a44`
   (`manifest.test.ts` keeps it in step with the token); the placeholder
   comment on the icons is removed.
5. A `Logo` component renders the mark beside the `BRAND` text, "My" in
   `accent` and "Chess" in `fg`, bold, tight tracking. The mark is
   `aria-hidden`, since the text carries the name. It replaces the plain
   `{BRAND}` in `shell/top-bar.tsx` and `entry-frame.tsx`. The brand string
   stays the one `BRAND` constant, so no user-visible text enters code.
6. `docs/design/README.md`: a Brand section (mark geometry, colours, the
   yellow rule) and the re-measured contrast table.
7. `docs/owner-rulings.md`: a new ruling that supersedes R-220, stating the
   green scheme and the yellow-only-in-the-logo rule.
8. `docs/superpowers/plans/2026-11-25-app-shell-and-visual-refresh.md` and
   its spec mention the old blue; they are history and are not edited.

## Out of scope

A social or open-graph image, an animated mark, a Lithuanian-specific
variant, and any change to the walnut board.

## Testing and checks

- A test for `Logo`: it renders the brand text, the mark is hidden from
  assistive technology, and it contains no other user-visible string.
- `tokens.test.ts` passes with the new values, at the thresholds it
  enforces today (the plan reads them from the test, not from this spec).
- `manifest.test.ts` passes with the new `ACCENT`.
- Existing `top-bar.test.tsx` and `entry-frame.test.tsx` keep passing.
- Screenshots at phone and desktop width, light and dark, of the top bar, the
  Today screen and the sign-in page, plus the icon at 16, 32, 180 and 512px.
  The icon PNG sizes are checked by opening the files.
- E2E is unaffected by colour; it runs in CI as usual.

## Risks

- A green interface makes "success" and "accent" close in hue; the
  yellow-green success covers it. The plan checks, on the real screens,
  that no success state relies on colour alone.
- The yellow node is the only yellow in the product; it must not be reused
  as a state colour, so it is not a token.
