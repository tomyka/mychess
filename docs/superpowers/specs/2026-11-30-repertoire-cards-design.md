# Repertoire cards (#412)

Issue #412: My repertoires and Today's repertoire list share one card, a
small board of the repertoire's split position beside its facts and one
next step (layout A of the #411 review, picked by the owner on
2026-11-30). The list is split into "Needs you today" and "Up to date"
under an All / White / Black filter. Visual reference: layout A in the
#411 mockup (https://claude.ai/artifact/573RJscW37V8bieR8Ppqcb); where the
mockup and a ruling differ, the ruling wins (the mockup's "Open" button on
an up-to-date card is not built: R-243 says no button).

## The rulings applied

New (owner, 2026-11-30, `docs/owner-rulings.md`):

- **R-241:** A repertoire card shows a small board of its split position:
  follow chapter 1's main line from the start until the first position with
  more than one repertoire move; a line without a branch shows its last
  position; an empty repertoire shows the start position. The board is
  oriented to the repertoire's side.
- **R-242:** My repertoires lists "Needs you today" (repertoires with due or
  new moves, in the R-207 order) then "Up to date" (the R-145 order); an
  All / White / Black filter replaces the two side sections.
- **R-243:** A card's one button is Review N when moves are due, else Learn
  N new when new moves are left today, else none; a paused assignment and a
  coach's teaching material (R-230) have none. The card itself opens the
  repertoire.
- **R-244:** Today's repertoire list (R-221) uses the same card as My
  repertoires (R-241 to R-243).

Unchanged and applied:

- **R-207, R-145, R-221:** the order: due repertoires first in the
  `dueByRepertoire` order, the rest in learn order; `todayRows` already
  decides it and stays the one place that does.
- **R-222, R-46:** an assignment's coach, deadline and badges sit on its
  card; a paused assignment has no button (its due count is 0 and it cannot
  learn, so `todayRows` already gives it no action).
- **R-225, R-177, R-178, R-182:** learned % (bar and line) on every card,
  Mastered as the success pill, "New · N moves" when nothing is started.
- **R-230, R-231:** teaching material is off Today; its My repertoires card
  shows "Assigned to N", not the coach's own progress, and no button.
- **R-238, R-239:** each repertoire's own allowance decides "new moves left
  today", so Learn N new is that repertoire's remaining allowance.
- **R-160 / R-217:** no longer applies to My repertoires: R-242 orders the
  list by training, not by name. It still orders teaching material (see
  Open question 3).
- **R-217:** English only, every string from the catalogue.

## Lead decisions

Implementation and visual choices, not product rules. Marked (visual) where
the ux-designer may change them at sign-off without the owner.

1. **`splitPosition` lives in `packages/chess`** (`repertoire/split-position.ts`)
   and returns a position key. "From the start" is chapter 1's root
   (`graph.chapters[0].rootKey`): every builder chapter starts at the start
   position; an imported chapter with a `FEN` header starts at its own root.
   A repertoire with no chapter returns `START_KEY`; a chapter with no move
   returns its root. "More than one repertoire move" counts the moves chapter
   1 holds at that position (`chapterChildren`), the reading Open question 1
   asks the owner to confirm.
2. **"Needs you today" is a card with a button** (R-243's action is not
   null): `needsYouToday(row)` in `packages/chess` (`today-rows.ts`). Its
   order is `todayRows`' order filtered (due ones in R-207 order, then the
   learn-only ones in R-145 order); "Up to date" keeps `todayRows`' order of
   the rest, which is R-145 order since none of them is due. Open question 2
   asks whether a repertoire whose allowance is used up but with new moves
   left belongs in "Needs you today".
3. **Learn N new counts what a learn session of that repertoire alone
   teaches now**: the new moves in its learn outlook's lines, within its
   allowance left (R-238). `TodayRow.toLearn` replaces `canLearn` (nothing
   outside `today-rows.ts` reads it); `action` stays `review` / `learn` /
   null, and is `learn` exactly when `toLearn > 0` and nothing is due.
4. **The board thumbnail is a server-rendered static board**, not
   chessground: an 8x8 square in `board-light` / `board-dark` (the same
   conic gradient `board.css` paints), with one element per piece drawn by
   chessground's own cburnett piece set (`chessground.cburnett.css`, whose
   rules match `.cg-wrap piece.<role>.<color>`), placed by percentage. No
   JavaScript, no chessground instance per card, the same pieces as the live
   board. A pure `boardPieces(positionKey)` in `packages/chess` reads the
   placement. The thumbnail is decorative: `aria-hidden="true"`, no
   coordinates, no marks; the card's accessible name is the repertoire's
   name and its description carries the side, the facts and the progress,
   so nothing is said only by the picture.
5. **Thumbnail size** (visual; ux-designer, plan Task 0): 72px on a phone,
   88px from `md`; `rounded-board`. Both are multiples of 8, so each square
   is a whole pixel (9px, 11px) and the painted squares have no blurred
   seams; never smaller than 9px.
6. **The card is one `li` with a stretched name link** (visual and
   semantics): the name is the link, its `::after` covers the whole card so
   the card opens the repertoire (R-243); the button sits above it
   (`relative z-10`), so no interactive element nests in another. The focus
   ring is drawn on the stretched area so the whole card shows focus. The
   button is described by the name ("Review 8, Sicilian Najdorf").
7. **The button is `TONAL_BUTTON`** (visual; ux-designer, plan Task 0;
   the mockup drew it filled): full size, at least 44px, its own width, at
   the start of the words column under the standing line on every card.
   A column of filled accent buttons competed with Today's hero (Start
   review, the page's main action) and with My repertoires' New; tonal is
   the class for an action that belongs to the content, as Today's rows
   had. The same card on both pages: no denser variant on Today (the
   button beside the standing line wraps back under it at 375px and saves
   28px only at 390px).
8. **The side is named on the card** in the meta line's first part ("White ·
   6 chapters · 125 moves"): with the side sections gone (R-242), the
   board's orientation is the only other sign of it, and Today's rows
   already name it (R-221 spec). It is also in the card's accessible
   description.
9. **One card loader for both pages**: `apps/web/src/server/repertoire-cards.ts`
   joins the account's own repertoires, its live assignments and the
   request-cached all-repertoire training day into `RepertoireCardData`,
   computing each split position from the snapshot's graphs (entries and
   `others`, which hold the teaching material). No new query: Today gains
   the own-repertoire list read (`listRepertoires`, plus the coach-only
   assignee counts), My repertoires keeps its reads. A card whose graph is
   missing from the snapshot (it changed between the reads) shows the start
   position.
10. **The filter is three links** (`?side=white`, `?side=black`, none for
    All) in a `nav` named "Side", the chosen one `aria-current="true"`,
    drawn as a segmented control (`sunken` track, chosen segment `surface`
    with a 1px `border-strong` edge and `fg` text; 44px high, each segment
    the whole target; full width on a phone, its own width from `sm`; plan
    Task 0). It works without JavaScript and the server filters. Not stored
    (Open question 4).
11. **Today's list keeps its `h2` "My repertoires"** and drops the wrapping
    card: cards inside a card would nest two surfaces (visual).
12. **Spacing on My repertoires** (visual): the page's gap drops from
    `gap-8` to `gap-4` between header, filter and sections, `gap-3`
    between cards; the card's words column `gap-2`. Measured (plan, height
    note): with real names and meta lines a card with a button is about
    212px on a phone, so 375 x 667 shows the first card whole and the
    second's board and name (the list visibly goes on), 390 x 844 two
    whole cards. The first estimate of two whole cards at 375 x 667 does
    not hold.

## Design

### Chess (`packages/chess`)

- `repertoire/split-position.ts`: `splitPosition(graph): string` (R-241,
  decision 1). Walks `mainLine(graph, chapter1)` from the root, returns the
  first key on the line whose chapter children number more than one, else
  the line's last `to`, else the root, else `START_KEY`.
- `board-pieces.ts`: `boardPieces(key): BoardPiece[]`, each
  `{ file: 0-7, rank: 0-7, color: 'white' | 'black', role }` (`rank` 0 is
  the first rank) from the key's placement field. Keys come from
  `positionKey`, so a malformed placement is a programmer error and throws.
- `training/learn-outlook.ts`: `repertoireToLearn(day, id): number`.
- `training/today-rows.ts`: `TodayRow.toLearn` (replaces `canLearn`);
  `needsYouToday(row)`.
- All exported from `src/index.ts`.

### Domain, db

No change. Teaching material, paused and the assignment facts are decided
where they are today (`isTeachingMaterial`, `playerAssignments`,
`isTrainingActive`).

### Web (`apps/web`)

- **`server/repertoire-cards.ts`** (new): `RepertoireCardData` (id, name,
  side, split key, chapters, moves, `facts` as own or assigned, `training`
  as standing, due, toLearn and action, or null for teaching material), a
  pure `cardsOf(...)` join, and `repertoireCards(account)` returning the
  cards in `todayRows` order, teaching material last by name. Replaces
  `trainedStandings`. `myRepertoires` and `myAssignedRepertoires` keep
  their callers elsewhere or are removed if knip finds them unused.
- **`app/board/board-thumbnail.tsx`** and **`board-thumbnail.css`**:
  `BoardThumbnail({ positionKey, orientation })`, decision 4.
- **`app/repertoire-card/`** (new): `RepertoireCard({ card, now })`, the
  meta hooks moved out of `repertoire-list.tsx` (`useOwnMeta`,
  `useAssignedMeta`, `Tag`, `MetaLine`), and `CardAction` (R-243).
- **`app/repertoires/repertoire-list.tsx`**: `RepertoireList({ cards, side, now })`
  renders the filter and the two sections; `SideGroup`, `SideKing` use and
  the name sort go (`SideKing` stays if anything else uses it, else knip
  removes it).
- **`app/repertoires/side-filter.tsx`** (new): decision 10.
- **`lib/routes.ts`**: `readRepertoiresQuery` gains `side: Side | null`;
  `repertoiresListPath(side)`.
- **`app/today/repertoire-rows.tsx`**: renders `RepertoireCard` per trained
  card; `server/today-page.ts` builds `TodayPage.cards` from
  `repertoireCards` (training not null) and keeps `offers` and `linked`.
- **Catalogue**: `repertoireCard.review` ("Review {count}"),
  `repertoireCard.learnNew` ("Learn {count} new"), `repertoires.list.needsYou`
  ("Needs you today"), `repertoires.list.upToDate` ("Up to date"),
  `repertoires.list.filter` ("Side"), `repertoires.list.all` ("All"); the
  unused `today.review`, `today.learn` and side-section keys are removed.
- **Loading** (`(list)/loading.tsx`): card skeletons in the new card's
  height, with the filter's block.

### Layout

Phone, 390px (My repertoires):

```
| My repertoires   [Import PGN] [ New ] |
| Build your openings or import PGN.    |
| [  All  |  White  |  Black  ]         |  filter, sunken track, 44px
| Needs you today                       |  h2 text-lg semibold
| +-----------------------------------+ |
| | +------+ Sicilian, Taimanov [Asg] | |  board 72px | name, tag, badges
| | |board | Black · R. Vaitkus ·     | |  meta, fg-muted
| | |72px  | due Dec 20 · 6 ch · 125  | |
| | +------+ ======-------            | |  LearnedBar
| |          16% learned · 51 due     | |  standing line
| |          [ Review 51 ]            | |  TONAL, 44px
| +-----------------------------------+ |
| Up to date                            |
| +-----------------------------------+ |
| | [board]  Italian Game             | |
| |          White · 8 ch · 106 moves | |
| |          ============ Mastered    | |  no button
| +-----------------------------------+ |
```

Desktop: the content container (1040px); each section's cards in two
columns from `md` (provisional, Open question 5). Today: the same card in
its right column, one column.

## Testing

- **Unit (chess):** `splitPosition`: an empty repertoire (start); a line
  without a branch (its last position); a branch after the first move (the
  position after 1.e4); two moves at the root (the root); chapter 1 only,
  with another chapter branching earlier at a shared position (pins
  decision 1); a chapter with no move (its root); a line ending on a
  repetition. `boardPieces`: the start position's 32 pieces and their
  squares; a position after 1.e4; property test that a key from any legal
  game has as many pieces as its placement has letters. `repertoireToLearn`
  and `TodayRow.toLearn`: allowance left caps it; a used-up allowance and a
  paused repertoire give 0; `action` is `learn` exactly when nothing is
  due and `toLearn > 0`.
  `needsYouToday`: review and learn rows yes, none no.
- **Unit (web server):** `cardsOf`: the `todayRows` order; own, fork and
  assigned facts; teaching material last, by name, `training` null; a
  missing graph gives the start position; a missing assignment fact drops
  the card (as Today does today).
- **Component:** `BoardThumbnail` (64 squares' worth of pieces placed,
  flipped for Black, `aria-hidden`), `RepertoireCard` (the stretched link's
  name and description, the button per R-243 with its target and its
  description, no button for paused and teaching material, badges, meta,
  Mastered), `RepertoireList` (two sections and their order, a hidden empty
  section, the filter's links and `aria-current`, the filtered empty line,
  the no-repertoire empty state), `TodayView` with cards.
- **E2E:** a new `@mobile` journey on My repertoires: a due repertoire under
  "Needs you today" with Review N, an up-to-date one without a button, the
  White filter hiding a Black one, Review N starting that repertoire's
  review and the card moving to "Up to date" when done. Existing journeys
  that read cards or rows (`coach-screens`, `home`, the `today` and
  `repertoires` support helpers) are updated.
- **Sign-off (ux-designer):** 375x667, 390x844 and 1280x800, light and
  dark: My repertoires with both sections and each filter, Today, a paused
  and an overdue assignment, teaching material, long names, an empty
  repertoire; keyboard pass (card focus ring, button order), 200% zoom,
  forced colours; contrast of the filter's chosen segment.

## Done means

R-241 to R-244 hold on phone and desktop in both themes; the existing card
facts (tag, coach, deadline, badges, learned bar and line, "Assigned to N"
on teaching material) are kept; `docs/design/repertoire-screen.md` section 1
and `docs/design/README.md` (Today) describe the card; the gate and E2E are
green; the ux-designer has signed off with screenshots; #412 closed with the
commit range and the CI run.

## Open questions for the owner

All eight answered by the owner on 2026-11-30 as proposed below: R-245 to R-252 in `docs/owner-rulings.md`.

1. R-241 "the first position with more than one repertoire move": the moves
   chapter 1 holds at that position, or every move the repertoire holds
   there (another chapter's too)? They differ when another chapter
   transposes into chapter 1's main line. The plan builds "chapter 1's
   moves" unless you say otherwise.
2. R-242 "repertoires with due or new moves": does a repertoire with new
   moves left but today's allowance used up (no Learn button, R-243) count
   as "Needs you today", or only one with a button? The plan builds "only
   with a button".
3. Where does a coach's teaching material go: "Up to date" (it is not
   trained, so it never needs the coach today), a third section, or
   somewhere else, and in what order (name, as R-160)? The plan puts it at
   the end of "Up to date" by name.
4. Should the All / White / Black filter be remembered (per account or per
   device) or reset to All on every visit? The plan keeps it in the URL
   only, so it resets when the tab is opened again.
5. Desktop: how many card columns per section at 1280px, one or two? The
   plan uses two from `md` on My repertoires and one in Today's right
   column.
6. Empty states: when a section has no card, is its heading hidden or shown
   with a line ("Nothing needs you today")? And under White or Black with
   nothing of that side, is "No White repertoire yet." still the line? The
   plan hides an empty section and keeps the existing side line.
7. R-244 "the same card (R-241 to R-243)": does Today's list also get the
   two sections and the filter (R-242), or only the card? The plan gives
   Today the card only and keeps its R-221 order and heading.
8. The issue keeps "R-231 assignee rows for teaching material" on the card;
   today's card says only "Assigned to N" and the rows are on the
   Repertoire screen. Is "Assigned to N" what to keep, or should the card
   grow the assignee rows? The plan keeps "Assigned to N".
