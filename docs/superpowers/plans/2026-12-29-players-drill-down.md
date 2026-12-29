# Plan: Players page drill-down (#530)

Spec: `docs/superpowers/specs/2026-12-29-players-drill-down-design.md`
(R-328). Each task is test-first: the failing test, then the code, then a
commit. Before each commit the static gate
(`node quality/gate.mjs check --static`) and the changed packages' tests run.

## Shape

- **The tree**: a search's games become one tree in the domain, colour,
  then family, then variation, then games. Each node carries its count,
  score and share. The page only chooses which branch to show.
- **One family rule**: grouping and prep use the same rule (`gameFamily`),
  so an opening row and its prep row always join by family name.
- **One component tree**: all four levels render. Breakpoint classes show
  three columns from `lg` and one level below it. The level a phone shows
  is the drill state, held in the query (`colour`, `opening`, `variation`)
  and moved with `history.pushState`.
- **Prep logic stays**: the rows come from `usePrepRows` on the filtered
  games of the chosen side, and `isTicked`, `tickKey` and `CheckButton`
  move unchanged. Only where they are drawn changes.

## Tasks

1. **chess** `openings/family.ts` (chess-dev):
   - `openingVariationHead(name)`: after the first `:`, up to the first
     `,`, trimmed; null for the family alone or no name.
   - `gameFamily(eco, name)`: the name's family, else the ECO entry's
     family, else null ("Other").
   - `prep/prep-families.ts` switches to `gameFamily`, with no change in
     behaviour. Its tests stay green.
   - Table tests: comma and no comma, empty parts, ECO fallback, unknown
     code.
2. **domain** `broadcast-game.ts` (backend-dev):
   - `PreparationGame` gains `eco`.
   - `groupByColourAndFamily` groups by `gameFamily` and adds `share` and
     `variations` (`VariationGroup`: variation, games newest first, score,
     share).
   - Order: most first, ties by name, null last.
   - Tests: the order and its ties, shares per level, the unnamed
     variation, the unknown family last, newest first inside a variation,
     and a nameless game with an ECO code joining its named family.
3. **web** `players/use-drill.ts` (web-dev):
   - Reads `colour`, `opening` and `variation` from `useSearchParams`, and
     parses them against the tree. An unknown value falls back to the top
     row.
   - Exposes the choices and the phone level.
   - `choose*` push a history entry.
   - Changing the colour or the speed resets the opening and variation.
   - The default colour is `prepSide`'s, from the opponent's side.
   - Hook tests with a mocked history, covering Back.
4. **web** `colour-switch.tsx` and `speed-chips.tsx` (web-dev):
   - Toggle-button groups, with counts and the side line.
   - The chips replace `found-games.tsx`'s select.
   - Component tests: pressed state, counts, labels from the catalogue.
5. **web** `opening-list.tsx` and `prep-status.tsx` (web-dev):
   - Rows join the family groups to `PrepRow`s by family. Each row has the
     box, name, bar, share, count, score, "Most likely" and the badge.
   - The check bar is today's `CheckButton` and one-off note, sticky on
     the phone.
   - `Flag` and `RowDetails` move to `prep-status.tsx`.
   - The tests of `prepare-panel.test.tsx` move here: default ticks,
     disabled boxes, ticks per side, too many entries, check link.
   - New tests: the badge mapping, the join with no prep row (loading or
     refused), and the R-327 rows with no share.
6. **web** `variation-list.tsx` and `variation-games.tsx` (web-dev):
   - Variation rows: share within the opening, "Most likely", and the
     "Your repertoire here" footer with `RowDetails`.
   - Games: `GameItem` and `Credit` move from `game-list.tsx`.
   - Component tests.
7. **web** `search-result.tsx` (web-dev):
   - The new grid, from `lg`: header and chips, the toggles, then three
     columns. Below `lg`: one level, with back links, and focus on the
     level heading when it changes.
   - The compact progress keeps its live regions (#347).
   - The no-games (R-327) and colour-without-games layouts.
   - The restore from `saved-search.ts`: the side gives the colour, and
     the ticks come back.
   - Remove `found-games.tsx`, `use-family-disclosures.ts`,
     `prepare-panel.tsx` and the old parts of `game-list.tsx`, with their
     tests.
   - Catalogue keys: add the new ones and drop the unused ones (knip and
     the catalogue check pass).
   - `fide-search.test.tsx` is updated to the new structure.
8. **E2E** (qa):
   - `fide-search.spec.ts`: colour, opening, variation and games, with
     shares in order and the speed filter narrowing every level.
   - `players-prep.spec.ts`: tick two openings, check, Done restores the
     side and the ticks.
   - A @mobile journey: drill down, then go up with the back link and with
     the browser's Back.
9. **Sign-off and docs** (ux-designer, lead):
   - Screenshots at phone and desktop width in both themes, side by side.
   - `docs/CONTEXT.md` **Opening family**: add the variation cut.
   - After the slice: `mp-code-review` on the diff,
     `improve-codebase-architecture` on the files, and `retro`.

## Risks

- **History**: `pushState` with the App Router needs Next 14.1 or later
  (present). If `useSearchParams` does not follow it in a test,
  `use-drill` falls back to `router.push` with `{ scroll: false }`. That
  is a client navigation, and the page's server component only reads
  `restore`.
- **E2E fixtures**: the broadcast fixture must hold at least two
  variations of one opening and two speeds, or the shares and the filter
  are not exercised. qa extends `broadcast-fixture.ts` if needed and
  regenerates the committed dumps (the fixture test guards them).
