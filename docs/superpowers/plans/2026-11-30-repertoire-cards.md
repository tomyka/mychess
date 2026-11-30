# Repertoire cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** My repertoires and Today's list share one card: a small board of the repertoire's split position, its facts and progress, and one next step; My repertoires splits into "Needs you today" and "Up to date" under an All / White / Black filter (R-241 to R-244; issue #412).

**Architecture:** The rules live in `packages/chess`: `splitPosition(graph)` (R-241), `boardPieces(key)` for the thumbnail, `TodayRow.toLearn` and `needsYouToday(row)` (R-242, R-243) next to `todayRows`, which keeps deciding the order. `apps/web` gets one server loader, `repertoireCards(account)`, that joins the account's own repertoires, its assignments and the request-cached training day into card data; one `RepertoireCard` component renders it on both pages; a static, server-rendered `BoardThumbnail` draws the position with chessground's cburnett pieces. No domain or db change.

**Tech Stack:** TypeScript, chess.js, Next.js App Router (server components), next-intl, Tailwind tokens, vitest, Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-repertoire-cards-design.md`. Rulings R-241 to R-244.

**Agents:** Task 0 ux-designer; Tasks 1-3 chess-dev; Tasks 4-9 web-dev; Task 10 qa; Task 11 ux-designer; Task 12 lead. Every task then goes qa -> architect (`mp-code-review` on its diff) -> ux-designer when marked `- UX` -> the lead commits (docs/agent-team.md, Pipeline step 5). No task is security-sensitive: no access rule changes, and the card loader reads only the session account's own rows through the existing scoped queries.

**Owner questions:** the spec's questions 1-8 were answered as proposed (R-245 to R-252, 2026-11-30); build those answers. No owner stop is needed before Tasks 1, 3, 5, 7 or 8.

**Commands** (from the repo root):
- chess tests: `pnpm --filter @mychess/chess exec vitest run <path>`
- web unit tests: `pnpm --filter @mychess/web exec vitest run <path>`
- web component tests: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts <path>`
- typecheck: `pnpm -r typecheck`
- before each commit: `node quality/fix.mjs`, then typecheck and the changed packages' tests. Never pipe the gate into `tail` before a commit.

---

## Phone height note (Task 0 checks it before any code)

Measured by Task 0 (2026-11-30) on the local stack as `persona-1400-2000`, with the current shell and header and a mock of the planned filter, section heading and cards (Task 0 outcome below). Shell on a tab page: top row 56px, tab bar 56px (+ safe area). My repertoires with the spacing of spec decision 12 (page `gap-4`):

| Block | Height (px) |
| --- | --- |
| page top padding (`CONTENT` `py-6`) | 24 |
| header (h1 "My repertoires" on two lines beside Import PGN and New, intro) | 92 |
| gap + filter (44) + gap | 76 |
| section heading "Needs you today" (`text-lg`, 26) + gap 12 | 38 |
| **above the first card** (first card top at y = 286) | **230** |
| own card with a button, the persona's real names: name on two lines, meta on two lines (padding 24, name 48, meta 40, bar and line 30, button 44, gaps 24) | 212 |
| assigned card with a button (the tag wraps under the name, meta on two lines) | 218 |
| assigned and Overdue, with a button | 220 |
| card without a button (Mastered) | 138 at 390, 166 at 375 (meta on three lines) |
| gap between cards | 12 |

The first estimate (158px a card) assumed one-line names and meta lines; at 375px the words column is 231px wide (343 - 24 padding - 2 border - 72 board - 12 gap), so "Black · 6 chapters · 123 moves · changed Feb 1" and most Lithuanian names take two lines.

| Viewport | Room for cards (height - 112 shell - 230) | Cards fully visible |
| --- | --- | --- |
| 375 x 667 | 325 | 1, then the second card's board, name and tag (about 100px of it) |
| 390 x 844 | 502 | 2, then the top of the third |
| 1280 x 800 | (desktop top bar, two columns) | the persona's 3 cards with a button in two rows (190px each), then the "Up to date" heading at y = 690 |

Today, measured: greeting 24, hero 257 (112 due, both buttons), the list's h2 28: the first card starts at y = 432. At 375 x 667 its name, meta and progress are visible and its button falls about 33px under the tab bar; at 390 x 844 one card shows whole and the second's top 130px. Today's current rows showed no more (their first row, 223px tall, also ended under the tab bar), and the hero above holds Start review and Learn. Task 0 keeps one card on both pages (outcome below).

---

## File map

| File | Change |
| --- | --- |
| `packages/chess/src/repertoire/split-position.ts` (+ test) | new: `splitPosition` |
| `packages/chess/src/board-pieces.ts` (+ test) | new: `boardPieces`, `BoardPiece` |
| `packages/chess/src/training/learn-outlook.ts` (+ test) | `repertoireToLearn` |
| `packages/chess/src/training/today-rows.ts` (+ test) | `TodayRow.toLearn` replaces `canLearn`; `needsYouToday` |
| `packages/chess/src/index.ts` | exports |
| `apps/web/src/app/board/board-thumbnail.tsx`, `board-thumbnail.css` (+ test) | new: `BoardThumbnail` |
| `apps/web/src/server/repertoires.ts` | `ownRepertoires(account)` from `myRepertoires` |
| `apps/web/src/server/assignment-pages.ts` | `assignedListItems(account)` from `myAssignedRepertoires` |
| `apps/web/src/server/repertoire-cards.ts` (+ test) | new: `RepertoireCardData`, `cardsOf`, `repertoireCards` |
| `apps/web/src/server/training.ts` | `trainingDay(account)` exported; `trainedStandings` removed |
| `apps/web/src/app/repertoire-card/card-meta.tsx` | moved meta hooks, `Tag`, `MetaLine` |
| `apps/web/src/app/repertoire-card/repertoire-card.tsx` (+ test) | new: `RepertoireCard`, `CardAction` |
| `apps/web/src/app/repertoires/side-filter.tsx` (+ test) | new: `SideFilter` |
| `apps/web/src/app/repertoires/repertoire-list.tsx` (+ test) | sections and filter |
| `apps/web/src/app/repertoires/(list)/page.tsx`, `loading.tsx` (+ test) | new data, skeletons |
| `apps/web/src/lib/routes.ts` (+ test) | `side` in the query, `repertoiresListPath` |
| `apps/web/src/app/today/repertoire-rows.tsx`, `today-view.tsx` (+ tests) | cards |
| `apps/web/src/server/today-page.ts` (+ test) | `cards` replace `rows` |
| `apps/web/src/i18n/messages/en.json` | keys |
| `apps/web/e2e/support/today.ts`, `support/repertoires.ts`, `coach-screens.spec.ts`, `home.spec.ts`, new `repertoire-cards.spec.ts` | E2E |
| `docs/design/repertoire-screen.md`, `docs/design/README.md`, `docs/CONTEXT.md` | docs |

---

### Task 0: Height budget and visual pre-check (ux-designer) - UX

No code. Pipeline step 4: before Task 4 starts.

- [ ] **Step 1:** Read the spec's Layout and Lead decisions 4-8, 10-12, the height note above, and the #411 mockup (layout A).
- [ ] **Step 2:** Check the height note against the current shell at 375x667 and 390x844 (measure the header and the shell rows on `/repertoires` in the local stack; correct the table's numbers where they differ).
- [ ] **Step 3:** Decide, as visual calls, the button style (spec decision 7), the thumbnail sizes (decision 5), and whether Today's card needs the denser variant. Write the outcome as a short note at the end of this task in the plan, so Tasks 4, 6 and 8 build it.
- [ ] **Step 4:** Report to the lead. Nothing to commit unless the plan changed; the lead commits the plan edit as `docs(plan): height budget for repertoire cards (#412)`.

**Outcome (ux-designer, 2026-11-30).** Measured as in the height note above; the spec's Lead decisions 5, 7, 10 and 12 and `docs/design/repertoire-screen.md` section 1 are updated to match. Tasks 6, 7 and 9 below already carry these values.

1. **Button: `TONAL_BUTTON`** (`accent` on `accent-subtle`, 5.0 / 6.6), not `PRIMARY_BUTTON`. With filled buttons, Today put a column of solid accent buttons under the hero's own Start review (the page's main action), and My repertoires put two to four of them under the header's New; tonal is the existing class for "an action that belongs to the content" (`buttons.ts`, Today's rows). Full size (`text-base`, `px-4`, 44px), its own width, at the start of the words column: one place for the thumb on every card.
2. **Thumbnail: 72px below `md`, 88px from `md`** (was 74 / 88): 72 and 88 are multiples of 8, so every square is a whole pixel (9 and 11) and the conic-gradient squares have no blurred seams at 1x, 2x or 3x. On a phone the board sets the card's height only on a card without progress (teaching material, an empty repertoire); on every other card the words column is taller, so a bigger board would only narrow the words and add lines.
3. **No denser variant on Today: one card on both pages** (R-244). Putting the button beside the standing line saves nothing at 375px (the line and "Review 51" need 239px of the 231px column, so it wraps back under the line) and 28px at 390px, where the room is enough anyway; cards in one list would sit their buttons in different places depending on the label's length. Today's first button below the fold at 375 x 667 is acceptable: the hero above it carries Start review and Learn.
4. **Words column `gap-2`** (8px between the name line, meta, progress and button; was `gap-1`): at 4px the tonal button's fill touches the standing line's text.
5. **The filter is 44px high, not 52:** the track has no padding; each segment is a full-height 44px link with a 4px transparent border and `bg-clip-padding`, so the chosen segment's `surface` fill reads as a pill inset in the `sunken` track. The chosen segment also has a 1px `border-strong` edge (`inset-ring`, drawn inside the transparent border; 3.1:1 on `sunken` in light, 4.1:1 in dark, so the choice does not rest on the near-white fill alone, WCAG 1.4.11) and `fg` text; the others `fg-muted` (5.3 / 7.7 on `sunken`). Full width on a phone; from `sm` its own width (segments `min-w-28`, 336px together), so it does not stretch across the 1040px column. Task 7's `SideFilter` carries these classes.
6. **Fold target restated:** decision 12's "two cards with a button above the fold at 375 x 667" cannot hold with real names and meta lines (one card and the head of the second do). The `gap-4` / `gap-3` spacing stays; the target becomes: at 375 x 667 the first card whole and the second card's board and name showing, so the list visibly continues; at 390 x 844 two whole cards.
7. **Skeletons** (Task 9) take the measured heights: the filter 44px, cards 212px below `md` and 190px from `md`.

---

### Task 1: `splitPosition` (chess-dev)

Owner question 1 (chapter 1's moves or the repertoire's) decides the `chapter 1 only` test; the plan pins "chapter 1's moves".

**Files:**
- Create: `packages/chess/src/repertoire/split-position.ts`
- Test: `packages/chess/src/repertoire/split-position.test.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import { START_KEY } from '../position-key';
import { emptyGraph, type RepertoireGraph, type Side } from './graph';
import { splitPosition } from './split-position';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

/** The position after the first move of `g` written `san`. */
function after(g: RepertoireGraph, san: string): string {
  const move = g.moves.find((m) => m.san === san);
  if (move === undefined) throw new Error(`no move ${san}`);
  return move.to;
}

describe('splitPosition (R-241)', () => {
  it('is the start position for an empty repertoire', () => {
    expect(splitPosition(emptyGraph('white'))).toBe(START_KEY);
    expect(splitPosition(emptyGraph('black'))).toBe(START_KEY);
  });

  it('is the last position of a line without a branch', () => {
    const g = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'Bc4'));
  });

  it('is the first position with more than one move', () => {
    const g = graph('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'e4'));
  });

  it('is the root when the first move already branches', () => {
    const g = graph('1. e4 c6 (1. d4 d5) *', 'black');
    expect(splitPosition(g)).toBe(START_KEY);
  });

  it('follows the main line past a single answer to a later branch', () => {
    const g = graph('1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 *', 'white');
    expect(splitPosition(g)).toBe(after(g, 'Nf3'));
  });

  it('reads chapter 1 only, whatever another chapter holds there', () => {
    // Chapter 2 plays 1... c5 from the position after 1.e4, which chapter 1
    // reaches with a single move: chapter 1 has no branch (owner question 1).
    const g = graph(
      '[Event "A"]\n\n1. e4 e5 2. Nf3 *\n\n[Event "B"]\n\n1. e4 c5 *',
      'white',
    );
    expect(g.chapters).toHaveLength(2);
    expect(splitPosition(g)).toBe(after(g, 'Nf3'));
  });

  it('is the root of chapter 1 when it has no move', () => {
    const g: RepertoireGraph = {
      ...emptyGraph('white'),
      chapters: [
        { id: 'c1', rootKey: START_KEY, intro: null, nameSource: { kind: 'index', number: 1 } },
      ],
    };
    expect(splitPosition(g)).toBe(START_KEY);
  });

  it('stops on a line that returns to a position it passed', () => {
    const g = graph('1. Nf3 Nf6 2. Ng1 Ng8 *', 'white');
    expect(splitPosition(g)).toBe(START_KEY);
  });
});
```

The last case: `Ng8` lands on the start position, already on the path, so the main line ends there and its last `to` is the start key.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/repertoire/split-position.test.ts`
Expected: FAIL, cannot resolve `./split-position`.

- [ ] **Step 3: Implement**

```ts
/**
 * A repertoire's split position (R-241): the position its card shows.
 * Chapter 1's main line from its root, up to the first position where
 * chapter 1 holds more than one move; a line without a branch ends on its
 * last position; a repertoire without a chapter shows the start position.
 */
import { START_KEY } from '../position-key';
import type { RepertoireGraph } from './graph';
import { chapterWalks, chapterChildren } from './walk';

export function splitPosition(graph: RepertoireGraph): string {
  const [first] = graph.chapters;
  if (first === undefined) return START_KEY;
  const children = chapterChildren(graph)(first.id);
  let key = first.rootKey;
  for (const move of chapterWalks(graph)(first.id).mainLine()) {
    if (children(key).length > 1) return key;
    key = move.to;
  }
  return key;
}
```

- [ ] **Step 4: Export** in `packages/chess/src/index.ts`, next to the other `./repertoire/*` exports:

```ts
export { splitPosition } from './repertoire/split-position';
```

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @mychess/chess exec vitest run src/repertoire`
Expected: PASS.

- [ ] **Step 6: Commit** (lead, after qa and architect)

```bash
git add packages/chess/src/repertoire/split-position.ts packages/chess/src/repertoire/split-position.test.ts packages/chess/src/index.ts
git commit -m "feat(chess): a repertoire's split position (R-241, #412)"
```

---

### Task 2: `boardPieces` (chess-dev)

**Files:**
- Create: `packages/chess/src/board-pieces.ts`
- Test: `packages/chess/src/board-pieces.test.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { Chess } from 'chess.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardPieces } from './board-pieces';
import { positionKey, START_KEY } from './position-key';

describe('boardPieces', () => {
  it('reads the start position', () => {
    const pieces = boardPieces(START_KEY);
    expect(pieces).toHaveLength(32);
    expect(pieces).toContainEqual({ file: 4, rank: 0, color: 'white', role: 'king' });
    expect(pieces).toContainEqual({ file: 3, rank: 7, color: 'black', role: 'queen' });
    expect(pieces).toContainEqual({ file: 0, rank: 6, color: 'black', role: 'pawn' });
    expect(pieces).toContainEqual({ file: 6, rank: 0, color: 'white', role: 'knight' });
  });

  it('reads a position after 1.e4', () => {
    const key = positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    const pieces = boardPieces(key);
    expect(pieces).toContainEqual({ file: 4, rank: 3, color: 'white', role: 'pawn' });
    expect(pieces).not.toContainEqual({ file: 4, rank: 1, color: 'white', role: 'pawn' });
  });

  it('matches chess.js on any reachable position', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 40 }), (choices) => {
        const game = new Chess();
        for (const choice of choices) {
          const moves = game.moves();
          if (moves.length === 0) break;
          game.move(moves[choice % moves.length] ?? '');
        }
        const expected = game.board().flat().filter((s) => s !== null).length;
        expect(boardPieces(positionKey(game.fen()))).toHaveLength(expected);
      }),
      { numRuns: 50 },
    );
  });

  it('throws on a placement no position key has', () => {
    expect(() => boardPieces('rnbqkbnr/ppp w - -')).toThrow();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/board-pieces.test.ts`
Expected: FAIL, cannot resolve `./board-pieces`.

- [ ] **Step 3: Implement**

```ts
/**
 * The pieces of a position key, square by square, for a static board (the
 * repertoire card's thumbnail, R-241). Keys come from `positionKey`, so a
 * placement that is not eight ranks of eight squares is a programmer error.
 */
export type PieceRole = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export interface BoardPiece {
  /** 0 is the a-file. */
  readonly file: number;
  /** 0 is the first rank. */
  readonly rank: number;
  readonly color: 'white' | 'black';
  readonly role: PieceRole;
}

const ROLES: Readonly<Record<string, PieceRole>> = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};

function rankPieces(row: string, rank: number): BoardPiece[] {
  const pieces: BoardPiece[] = [];
  let file = 0;
  for (const char of row) {
    const empty = Number(char);
    if (Number.isInteger(empty) && empty > 0) {
      file += empty;
      continue;
    }
    const role = ROLES[char.toLowerCase()];
    if (role === undefined) throw new Error(`not a placement: ${row}`);
    const color = char === char.toLowerCase() ? 'black' : 'white';
    pieces.push({ file, rank, color, role });
    file += 1;
  }
  if (file !== 8) throw new Error(`not a placement: ${row}`);
  return pieces;
}

export function boardPieces(key: string): BoardPiece[] {
  const rows = (key.split(' ')[0] ?? '').split('/');
  if (rows.length !== 8) throw new Error(`not a position key: ${key}`);
  return rows.flatMap((row, index) => rankPieces(row, 7 - index));
}
```

- [ ] **Step 4: Export** in `packages/chess/src/index.ts`:

```ts
export { boardPieces, type BoardPiece, type PieceRole } from './board-pieces';
```

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @mychess/chess exec vitest run src/board-pieces.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/chess/src/board-pieces.ts packages/chess/src/board-pieces.test.ts packages/chess/src/index.ts
git commit -m "feat(chess): the pieces of a position key, for a static board (#412)"
```

---

### Task 3: Learn N new and "Needs you today" (chess-dev)

Owner question 2 (a used-up allowance with moves left) decides `needsYouToday`; the plan builds "only with a button".

**Files:**
- Modify: `packages/chess/src/training/learn-outlook.ts`, `today-rows.ts`, `training.ts` (re-exports, if it re-exports today-rows), `packages/chess/src/index.ts`
- Test: `packages/chess/src/training/learn-outlook.test.ts`, `today-rows.test.ts`

- [ ] **Step 1: Move the existing tests to `toLearn`**

In `today-rows.test.ts`, every `r.canLearn` becomes `r.toLearn > 0` (the expectations stay `true` / `false`):

Run: `rg -n "canLearn" packages/chess/src`
Expected: only `today-rows.ts` and `today-rows.test.ts`.

- [ ] **Step 2: Write the failing tests** (in `today-rows.test.ts`, using the file's `day`, `W`, `B`, `repertoire`, `fresh`, `dueNow`; `white` has three own moves, `black` two)

```ts
describe('Learn N new (R-243)', () => {
  it('counts the new moves a learn session of the repertoire would teach', () => {
    const rows = todayRows(day([W, B]), NOW);
    expect(rows.map((r) => [r.repertoireId, r.toLearn])).toEqual([
      ['w', 3],
      ['b', 2],
    ]);
  });

  it('caps the count at the allowance left today (R-238)', () => {
    const rows = todayRows(
      day([W], [], {
        allowance: allowanceOf({ newPerDay: 10, taught: new Map([['w', 9]]) }),
      }),
      NOW,
    );
    expect(rows.map((r) => r.toLearn)).toEqual([1]);
  });

  it('is 0 for a paused assignment (R-46)', () => {
    const rows = todayRows(day([repertoire(white, 'p', false)]), NOW);
    expect(rows.map((r) => [r.toLearn, r.action])).toEqual([[0, null]]);
  });

  it('is learn only when nothing is due', () => {
    const rows = todayRows(day([W], [dueNow(E4)]), NOW);
    expect(rows.map((r) => [r.due, r.toLearn, r.action])).toEqual([[1, 2, 'review']]);
  });
});

describe('needsYouToday (R-242)', () => {
  it('holds a repertoire with a button, not one without', () => {
    const rows = todayRows(day([W, B], [fresh(C6), fresh(D5)]), NOW);
    expect(rows.map((r) => [r.repertoireId, needsYouToday(r)])).toEqual([
      ['w', true],
      ['b', false],
    ]);
  });

  it('holds a repertoire with moves due', () => {
    const rows = todayRows(day([B], [dueNow(C6), fresh(D5)]), NOW);
    expect(needsYouToday(rows[0] ?? fail())).toBe(true);
  });

  it('leaves out a repertoire whose allowance is used, moves left (owner question 2)', () => {
    const rows = todayRows(
      day([W], [], {
        allowance: allowanceOf({ newPerDay: 10, taught: new Map([['w', 10]]) }),
      }),
      NOW,
    );
    expect(rows.map(needsYouToday)).toEqual([false]);
  });
});

function fail(): never {
  throw new Error('expected a row');
}
```

Add `needsYouToday` to the file's import from `./today-rows`.

In `learn-outlook.test.ts`, with that file's own day builder:

```ts
it('counts one repertoire’s new moves left today (repertoireToLearn)', () => {
  // A repertoire with three untracked own moves, default allowance 10.
  expect(repertoireToLearn(dayOf([threeMoves]), threeMoves.id)).toBe(3);
  expect(repertoireToLearn(dayOf([threeMoves]), 'unknown')).toBe(0);
});
```

(`dayOf` and `threeMoves` stand for the file's existing builder and a three-move fixture; reuse them as they are named there.)

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/training/today-rows.test.ts src/training/learn-outlook.test.ts`
Expected: FAIL, `toLearn` undefined, `needsYouToday` and `repertoireToLearn` not exported.

- [ ] **Step 4: Implement** in `learn-outlook.ts`, after `repertoireLearn`:

```ts
/**
 * The new moves a learn session of `repertoireId` alone teaches now: its
 * lines within its allowance left today (R-238); 0 for a paused or unknown
 * repertoire. The count Learn N new shows (R-243).
 */
export function repertoireToLearn(day: LearnDay, repertoireId: string): number {
  const own = learnOutlook(day).repertoires.find(
    (r) => r.repertoireId === repertoireId,
  );
  return own === undefined ? 0 : newKeys(own.lines).length;
}
```

In `today-rows.ts`: replace `canLearn` with `toLearn` in `TodayRow`, its doc comment "The new moves a learn session of it alone teaches now (`repertoireToLearn`); 0 when paused or the allowance is used.", and `rowOf`:

```ts
  const toLearn = repertoireToLearn(day, repertoire.id);
  return {
    repertoireId: repertoire.id,
    due,
    toLearn,
    action: actionOf(due, toLearn > 0),
    standing,
  };
```

(import `repertoireToLearn` instead of `repertoireLearn`), and add:

```ts
/**
 * Whether My repertoires lists the row under "Needs you today" (R-242):
 * it has a button, Review or Learn (R-243).
 */
export const needsYouToday = (row: Pick<TodayRow, 'action'>): boolean =>
  row.action !== null;
```

- [ ] **Step 5: Export** `needsYouToday` and `repertoireToLearn` from `src/index.ts` (and from `training/training.ts` if it lists the training exports).

- [ ] **Step 6: Run the chess tests and the typecheck**

Run: `pnpm --filter @mychess/chess exec vitest run src/training` then `pnpm -r typecheck`
Expected: PASS. `apps/web` does not read `canLearn` (checked: no hit outside chess).

- [ ] **Step 7: Commit**

```bash
git add packages/chess/src
git commit -m "feat(chess): Learn N new and Needs you today on Today's rows (R-242, R-243, #412)"
```

---

### Task 4: `BoardThumbnail` (web-dev) - UX

**Files:**
- Create: `apps/web/src/app/board/board-thumbnail.tsx`, `apps/web/src/app/board/board-thumbnail.css`
- Test: `apps/web/src/app/board/board-thumbnail.test.tsx`

- [ ] **Step 1: Spike the piece set** (no commit): render `<span class="cg-wrap"><piece class="white king" /></span>` in a scratch component with `@lichess-org/chessground/assets/chessground.cburnett.css` imported, open it in the dev server and confirm the cburnett king shows. `React.createElement('piece', props)` is typed by React's string overload; confirm `pnpm --filter @mychess/web typecheck` accepts it. If it does not, stop and tell the lead (a JSX intrinsic declaration is the fallback).

- [ ] **Step 2: Write the failing test**

```tsx
import { START_KEY, positionKey } from '@mychess/chess';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardThumbnail } from './board-thumbnail';

const pieces = (root: HTMLElement): Element[] => [...root.querySelectorAll('piece')];

describe('BoardThumbnail', () => {
  it('draws every piece of the position, hidden from assistive technology', () => {
    const { container } = render(<BoardThumbnail positionKey={START_KEY} orientation="white" />);
    const board = container.firstElementChild;
    expect(board?.getAttribute('aria-hidden')).toBe('true');
    expect(pieces(container)).toHaveLength(32);
  });

  it('puts White at the bottom for White', () => {
    const { container } = render(<BoardThumbnail positionKey={START_KEY} orientation="white" />);
    const king = container.querySelector('piece.white.king') as HTMLElement;
    expect(king.style.left).toBe('50%');
    expect(king.style.top).toBe('87.5%');
  });

  it('turns the board for Black', () => {
    const { container } = render(<BoardThumbnail positionKey={START_KEY} orientation="black" />);
    const king = container.querySelector('piece.white.king') as HTMLElement;
    expect(king.style.left).toBe('37.5%');
    expect(king.style.top).toBe('0%');
  });

  it('draws a position after 1.e4', () => {
    const key = positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    const { container } = render(<BoardThumbnail positionKey={key} orientation="white" />);
    const pawns = [...container.querySelectorAll<HTMLElement>('piece.white.pawn')];
    expect(pawns.some((p) => p.style.left === '50%' && p.style.top === '50%')).toBe(true);
  });
});
```

If `as HTMLElement` trips the lint rules, use `querySelector<HTMLElement>(...)` and a guard that throws.

- [ ] **Step 3: Run it to see it fail**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/board/board-thumbnail.test.tsx`
Expected: FAIL, cannot resolve `./board-thumbnail`.

- [ ] **Step 4: Implement**

`board-thumbnail.css`:

```css
/* The repertoire card's static board (R-241, #412): the live board's
   squares (board.css) and chessground's cburnett pieces, without
   chessground. `.cg-wrap` is on the root only so the cburnett rules
   (`.cg-wrap piece.<role>.<color>`) apply. */
.board-thumb {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  background: conic-gradient(
      var(--color-board-dark) 25%,
      var(--color-board-light) 0 50%,
      var(--color-board-dark) 0 75%,
      var(--color-board-light) 0
    )
    0 0 / 25% 25%;
}

.board-thumb piece {
  position: absolute;
  width: 12.5%;
  height: 12.5%;
  background-size: cover;
}
```

`board-thumbnail.tsx`:

```tsx
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './board-thumbnail.css';
import { boardPieces, type BoardPiece, type Side } from '@mychess/chess';
import { createElement, type JSX } from 'react';

const percent = (squares: number): string => `${String(squares * 12.5)}%`;

/** Where a piece sits, from the top left, with `orientation` at the bottom. */
function placeOf(piece: BoardPiece, orientation: Side): { left: string; top: string } {
  const white = orientation === 'white';
  return {
    left: percent(white ? piece.file : 7 - piece.file),
    top: percent(white ? 7 - piece.rank : piece.rank),
  };
}

/**
 * A small static board of `positionKey` (R-241), oriented to `orientation`.
 * Decorative: the card that holds it says what it shows in words.
 */
export function BoardThumbnail({
  positionKey,
  orientation,
  className = '',
}: {
  readonly positionKey: string;
  readonly orientation: Side;
  readonly className?: string;
}): JSX.Element {
  return (
    <span aria-hidden="true" className={`cg-wrap board-thumb rounded-board ${className}`}>
      {boardPieces(positionKey).map((piece) =>
        createElement('piece', {
          key: `${String(piece.file)}${String(piece.rank)}`,
          className: `${piece.color} ${piece.role}`,
          style: placeOf(piece, orientation),
        }),
      )}
    </span>
  );
}
```

- [ ] **Step 5: Run the test**

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/board/board-thumbnail.tsx apps/web/src/app/board/board-thumbnail.css apps/web/src/app/board/board-thumbnail.test.tsx
git commit -m "feat(web): a static board thumbnail with the live board's pieces (#412)"
```

---

### Task 5: The card loader (web-dev)

Owner question 3 (where teaching material goes) decides `cardsOf`'s tail; the plan builds "end of Up to date, by name".

**Files:**
- Modify: `apps/web/src/server/repertoires.ts` (`ownRepertoires(account)`), `apps/web/src/server/assignment-pages.ts` (`assignedListItems(account)`), `apps/web/src/server/training.ts` (export `trainingDay`, remove `trainedStandings`)
- Create: `apps/web/src/server/repertoire-cards.ts`
- Test: `apps/web/src/server/repertoire-cards.test.ts`

- [ ] **Step 1: Take the account as a parameter.** In `repertoires.ts`, move `myRepertoires`' body into

```ts
/** `account`'s own repertoires as My repertoires shows them. */
export async function ownRepertoires(account: Account): Promise<MyRepertoire[]> {
  const items = await listRepertoires(getDb(), account.id);
  const assigned = await assignedByAccount(account);
  const counts = await assigneeCounts(account, assigned);
  return items.map(({ forkedFrom, ...item }) => {
    const teaching = isTeachingMaterial({ kind: 'own', repertoire: { id: item.id } }, assigned);
    return {
      ...item,
      forkCoachName: forkedFrom?.coachName ?? null,
      assignedTo: teaching ? (counts.get(item.id) ?? 0) : 0,
      teaching,
    };
  });
}
```

and delete `myRepertoires` (its only caller is the list page, rewritten in Task 7). In `assignment-pages.ts`, likewise `assignedListItems(player: Account)` from `myAssignedRepertoires`. In `training.ts`, export the cached day read as

```ts
/** The session account's all-repertoire training read, once per request. */
export const trainingDay = allDay;
```

(or rename `allDay` to `trainingDay` and export it) and delete `trainedStandings` and `TrainedStanding` once Task 7 no longer imports them (knip reports leftovers).

- [ ] **Step 2: Write the failing tests** for the pure join

```ts
import { emptyGraph, importPgn, splitPosition, START_KEY, type RepertoireGraph, type Standing, type TodayRow } from '@mychess/chess';
import { describe, expect, it } from 'vitest';
import { cardsOf, type CardSources } from './repertoire-cards';

const NOW = new Date('2026-11-30T09:00:00Z');
const STANDING = { counts: { learned: 0, due: 0, skipped: 0, notStarted: 3 }, mastered: false } as unknown as Standing;

function graph(pgn: string): RepertoireGraph {
  const r = importPgn(pgn, 'white');
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

const ITALIAN = graph('1. e4 e5 2. Nf3 Nc6 3. Bc4 *');

const row = (repertoireId: string, over: Partial<TodayRow> = {}): TodayRow => ({
  repertoireId, due: 0, toLearn: 0, action: null, standing: STANDING, ...over,
});

const own = (id: string, name: string, teaching = false) => ({
  id, name, side: 'white' as const, chapters: 1, moves: 5, updatedAt: NOW,
  forkCoachName: null, assignedTo: teaching ? 2 : 0, teaching,
});

const sources = (over: Partial<CardSources> = {}): CardSources => ({
  own: [], assigned: [], rows: [], graphs: new Map(), ...over,
});

describe('cardsOf', () => {
  it('keeps the training order of the rows', () => {
    const cards = cardsOf(sources({
      own: [own('a', 'Alpha'), own('b', 'Beta')],
      rows: [row('b', { due: 2, action: 'review' }), row('a')],
    }));
    expect(cards.map((c) => c.id)).toEqual(['b', 'a']);
  });

  it('puts teaching material last, by name, without training (owner question 3)', () => {
    const cards = cardsOf(sources({
      own: [own('t2', 'Zeta', true), own('a', 'Alpha'), own('t1', 'Eta', true)],
      rows: [row('a')],
    }));
    expect(cards.map((c) => [c.id, c.training === null])).toEqual([
      ['a', false], ['t1', true], ['t2', true],
    ]);
  });

  it('shows each card’s split position, the start one when its graph is missing', () => {
    const cards = cardsOf(sources({
      own: [own('a', 'Alpha'), own('b', 'Beta')],
      rows: [row('a'), row('b')],
      graphs: new Map([['a', ITALIAN]]),
    }));
    expect(cards.map((c) => c.split)).toEqual([splitPosition(ITALIAN), START_KEY]);
  });

  it('gives an assignment its coach, deadline and badges', () => {
    const cards = cardsOf(sources({
      assigned: [{
        repertoireId: 'x', name: 'Caro-Kann', side: 'black', chapters: 2, moves: 30,
        coachName: 'R. Vaitkus', deadline: null, badges: { overdue: false, paused: true, updated: false },
      }],
      rows: [row('x')],
      graphs: new Map([['x', emptyGraph('black')]]),
    }));
    expect(cards[0]?.facts).toEqual({
      kind: 'assigned', coachName: 'R. Vaitkus', deadline: null,
      badges: { overdue: false, paused: true, updated: false },
    });
  });

  it('carries a row’s due, toLearn and action as the card’s training', () => {
    const cards = cardsOf(sources({
      own: [own('a', 'Alpha')],
      rows: [row('a', { toLearn: 4, action: 'learn' })],
    }));
    expect(cards[0]?.training).toEqual({ standing: STANDING, due: 0, toLearn: 4, action: 'learn' });
  });

  it('leaves out a row with neither an own repertoire nor an assignment', () => {
    expect(cardsOf(sources({ rows: [row('gone')] }))).toEqual([]);
  });
});
```

Replace the `STANDING` cast with the real `Standing` shape from `packages/chess/src/training/coach-progress.ts` (the lint rules forbid `as unknown as` if `no-unsafe` rules flag it; build it with `repertoireStanding(emptyGraph('white'), new Map(), NOW)` if that is simpler).

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm --filter @mychess/web exec vitest run src/server/repertoire-cards.test.ts`
Expected: FAIL, cannot resolve `./repertoire-cards`.

- [ ] **Step 4: Implement** `apps/web/src/server/repertoire-cards.ts`

```ts
import 'server-only';
// One card per repertoire on My repertoires and Today (R-241 to R-244,
// #412): the account's own repertoires and live assignments, each with its
// split position and, where the account trains it, its training today, in
// Today's order (R-207, R-145); teaching material (R-230) last, by name.
import {
  splitPosition,
  START_KEY,
  type RepertoireGraph,
  type Side,
  type Standing,
  type TodayAction,
  type TodayRow,
} from '@mychess/chess';
import { byName, type Account } from '@mychess/domain';
import { assignedListItems, type AssignedListItem } from './assignment-pages';
import { ownRepertoires, type MyRepertoire } from './repertoires';
import { todayList, trainingDay } from './training';

export interface OwnCardFacts {
  readonly kind: 'own';
  readonly updatedAt: Date;
  readonly forkCoachName: string | null;
  readonly assignedTo: number;
}

export interface AssignedCardFacts {
  readonly kind: 'assigned';
  readonly coachName: string;
  readonly deadline: AssignedListItem['deadline'];
  readonly badges: AssignedListItem['badges'];
}

/** What the account trains of it today; null for teaching material. */
export interface CardTraining {
  readonly standing: Standing;
  readonly due: number;
  readonly toLearn: number;
  readonly action: TodayAction;
}

export interface RepertoireCardData {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** Its split position's key (R-241). */
  readonly split: string;
  readonly chapters: number;
  readonly moves: number;
  readonly facts: OwnCardFacts | AssignedCardFacts;
  readonly training: CardTraining | null;
}

export interface CardSources {
  readonly own: readonly MyRepertoire[];
  readonly assigned: readonly AssignedListItem[];
  readonly rows: readonly TodayRow[];
  readonly graphs: ReadonlyMap<string, RepertoireGraph>;
}

type Base = Omit<RepertoireCardData, 'split' | 'training'>;

const ownBase = (r: MyRepertoire): Base => ({
  id: r.id, name: r.name, side: r.side, chapters: r.chapters, moves: r.moves,
  facts: { kind: 'own', updatedAt: r.updatedAt, forkCoachName: r.forkCoachName, assignedTo: r.assignedTo },
});

const assignedBase = (a: AssignedListItem): Base => ({
  id: a.repertoireId, name: a.name, side: a.side, chapters: a.chapters, moves: a.moves,
  facts: { kind: 'assigned', coachName: a.coachName, deadline: a.deadline, badges: a.badges },
});

const trainingOf = (row: TodayRow): CardTraining => ({
  standing: row.standing, due: row.due, toLearn: row.toLearn, action: row.action,
});

const byCardName = byName((card: RepertoireCardData) => ({ name: card.name, id: card.id }));

/** The cards in the rows' order, then teaching material by name. */
export function cardsOf({ own, assigned, rows, graphs }: CardSources): RepertoireCardData[] {
  const bases = new Map<string, Base>([
    ...own.map((r) => [r.id, ownBase(r)] as const),
    ...assigned.map((a) => [a.repertoireId, assignedBase(a)] as const),
  ]);
  const card = (base: Base, training: CardTraining | null): RepertoireCardData => {
    const graph = graphs.get(base.id);
    return { ...base, split: graph === undefined ? START_KEY : splitPosition(graph), training };
  };
  const trained = rows.flatMap((row) => {
    const base = bases.get(row.repertoireId);
    return base === undefined ? [] : [card(base, trainingOf(row))];
  });
  const teaching = own
    .filter((r) => r.teaching)
    .map((r) => card(ownBase(r), null))
    .toSorted(byCardName);
  return [...trained, ...teaching];
}

/** The graphs of every repertoire the account's snapshot holds, teaching material included. */
async function snapshotGraphs(account: Account): Promise<ReadonlyMap<string, RepertoireGraph>> {
  const read = await trainingDay(account);
  if (read === undefined) return new Map();
  const { entries, others } = read.snapshot;
  return new Map([
    ...entries.map((e) => [e.repertoire.id, e.repertoire.graph] as const),
    ...others.map((o) => [o.id, o.graph] as const),
  ]);
}

/** The session account's cards; `account` is the session account the page holds. */
export async function repertoireCards(account: Account): Promise<RepertoireCardData[]> {
  const [own, assigned, rows, graphs] = await Promise.all([
    ownRepertoires(account),
    assignedListItems(account),
    todayList(account),
    snapshotGraphs(account),
  ]);
  return cardsOf({ own, assigned, rows, graphs });
}
```

Check `MyRepertoire`'s field names against `RepertoireListItem` in `packages/db` (`chapters`, `moves`, `updatedAt`); adjust the base builders to what is there. Keep each function under complexity 10.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `pnpm --filter @mychess/web exec vitest run src/server/repertoire-cards.test.ts` then `pnpm -r typecheck`
Expected: PASS. (The list page still imports `myRepertoires` until Task 7: do Step 1's deletions together with Task 7 if the typecheck fails here, keeping `myRepertoires` as a one-line wrapper `ownRepertoires(await requireOnboarded())` until then.)

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/server
git commit -m "feat(web): one card loader for My repertoires and Today (#412)"
```

---

### Task 6: `RepertoireCard` (web-dev) - UX

**Files:**
- Create: `apps/web/src/app/repertoire-card/card-meta.tsx` (moved from `repertoires/repertoire-list.tsx`: `changedFormat`, `useOwnMeta`, `useAssignedMeta`, `Tag`, `MetaLine`, `TAG_STYLE`, `TAG_KEY`), `apps/web/src/app/repertoire-card/repertoire-card.tsx`
- Test: `apps/web/src/app/repertoire-card/repertoire-card.test.tsx`
- Modify: `apps/web/src/i18n/messages/en.json`

- [ ] **Step 1: Catalogue keys.** Add under the top level:

```json
"repertoireCard": {
  "review": "Review {count}",
  "learnNew": "Learn {count} new"
},
```

and under `repertoires.list`: `"needsYou": "Needs you today"`, `"upToDate": "Up to date"`, `"filter": "Side"`, `"all": "All"`. (`today.review`, `today.learn` are removed in Task 8.)

- [ ] **Step 2: Write the failing tests**

```tsx
import { emptyGraph, repertoireStanding, START_KEY } from '@mychess/chess';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../../i18n/catalogue';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { RepertoireCard } from './repertoire-card';

const NOW = new Date('2026-11-30T09:00:00Z');

const IDLE: CardTraining = {
  standing: repertoireStanding(emptyGraph('black'), new Map(), NOW),
  due: 0,
  toLearn: 0,
  action: null,
};

/** The card's training with `over` applied. */
const training = (over: Partial<CardTraining>): CardTraining => ({ ...IDLE, ...over });

const card = (over: Partial<RepertoireCardData> = {}): RepertoireCardData => ({
  id: 'r-1', name: 'Sicilian, Taimanov', side: 'black', split: START_KEY,
  chapters: 6, moves: 125,
  facts: { kind: 'own', updatedAt: NOW, forkCoachName: null, assignedTo: 0 },
  training: IDLE,
  ...over,
});

function show(data: RepertoireCardData): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="Europe/Vilnius">
      <ul><RepertoireCard card={data} now={NOW} /></ul>
    </NextIntlClientProvider>,
  );
}
```

Import `CardTraining` with `RepertoireCardData`. Check `repertoireStanding`'s parameters in `packages/chess/src/training/coach-progress.ts` and pass what it takes. Tests, each its own `it` (`card({ training: training({ action: 'review', due: 8 }) })` and so on):

1. The card's link is named by the repertoire and opens it: `screen.getByRole('link', { name: 'Sicilian, Taimanov' })` has `href` `/repertoires/r-1`; for `facts.kind === 'assigned'` it is `assignedRepertoirePath('r-1')`.
2. The link's description holds the side and the meta: `toHaveAccessibleDescription(/Black · 6 chapters · 125 moves/)`.
3. Review N when due: `action: 'review', due: 8` shows a link "Review 8" to `trainingPath('review', 'r-1')`, described by the name (`toHaveAccessibleDescription('Sicilian, Taimanov')`).
4. Learn N new: `action: 'learn', toLearn: 10` shows "Learn 10 new" to `trainingPath('learn', 'r-1')`.
5. No button when `action` is null: `queryByRole('link', { name: /Review|Learn/ })` is null.
6. Teaching material (`training: null`, `assignedTo: 2`): "Assigned to 2" in the meta, no standing line, no button.
7. A paused assignment: the Paused badge, no button.
8. The thumbnail is hidden: `container.querySelector('.board-thumb')?.getAttribute('aria-hidden')` is `'true'`.
9. Mastered: a mastered standing shows the Mastered pill.

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/repertoire-card`
Expected: FAIL, cannot resolve `./repertoire-card`.

- [ ] **Step 4: Implement.** Move the meta helpers into `card-meta.tsx` unchanged except: `useOwnMeta` and `useAssignedMeta` take `RepertoireCardData` and prepend the side word (`t(card.side)` from `repertoires.list`), and read `facts`. Then `repertoire-card.tsx`:

```tsx
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { assignedRepertoirePath, repertoireRoute, trainingPath } from '../../lib/routes';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { AssignmentBadges } from '../assignment-badges';
import { BoardThumbnail } from '../board/board-thumbnail';
import { TONAL_BUTTON } from '../buttons';
import { StandingLine } from '../standing-line';
import { CARD } from '../surfaces';
import { MetaLine, Tag, useCardMeta } from './card-meta';

/** The card: the board, then its words; relative so the name link can cover it. */
const CARD_ITEM = `${CARD} relative flex items-start gap-3 p-3`;

/**
 * The name is the card's link; its ::after covers the card, so the card
 * opens the repertoire (R-243), and shows the focus ring for the whole card.
 */
const NAME_LINK =
  "line-clamp-2 text-base font-semibold after:absolute after:inset-0 after:rounded-card after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus";

/** The one button, above the stretched link; tonal, as it belongs to the content (Task 0). */
const ACTION = `${TONAL_BUTTON} relative z-10 self-start`;

function CardAction({ card, describedBy }: { readonly card: RepertoireCardData; readonly describedBy: string }): JSX.Element | null {
  const t = useTranslations('repertoireCard');
  const action = card.training?.action ?? null;
  if (action === null || card.training === null) return null;
  const label = action === 'review'
    ? t('review', { count: card.training.due })
    : t('learnNew', { count: card.training.toLearn });
  return (
    <Link href={trainingPath(action, card.id)} aria-describedby={describedBy} className={ACTION}>
      {label}
    </Link>
  );
}

const hrefOf = (card: RepertoireCardData): string =>
  card.facts.kind === 'assigned' ? assignedRepertoirePath(card.id) : repertoireRoute(card.id);

/** One repertoire on My repertoires or Today (R-241 to R-244). */
export function RepertoireCard({ card, now }: { readonly card: RepertoireCardData; readonly now: Date }): JSX.Element {
  const nameId = useId();
  const metaId = useId();
  const standingId = useId();
  const meta = useCardMeta(card, now);
  const { training } = card;
  return (
    <li className={CARD_ITEM}>
      <BoardThumbnail positionKey={card.split} orientation={card.side} className="w-[72px] shrink-0 md:w-[88px]" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link id={nameId} href={hrefOf(card)} title={card.name}
            aria-describedby={training === null ? metaId : `${metaId} ${standingId}`}
            className={NAME_LINK}>
            {card.name}
          </Link>
          <Tag tag={tagOf(card)} />
          {card.facts.kind === 'assigned' ? <AssignmentBadges flags={card.facts.badges} /> : null}
        </span>
        <MetaLine id={metaId} parts={meta} />
        {training === null ? null : (
          <span id={standingId}><StandingLine standing={training.standing} due={training.due} /></span>
        )}
        <CardAction card={card} describedBy={nameId} />
      </span>
    </li>
  );
}
```

with `tagOf(card)`: `'assigned'` for an assignment, `'fork'` when `facts.forkCoachName !== null`, else null; `useCardMeta` picks `useOwnMeta` or `useAssignedMeta` by `facts.kind`. Thumbnail sizes (72 / 88px), the button class (`TONAL_BUTTON`) and the words column's `gap-2` are Task 0's outcome. Check `outline-focus` against the token names in `tokens.css` (the focus ring token) and use the class the other links use.

- [ ] **Step 5: Run the tests**

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/repertoire-card apps/web/src/i18n/messages/en.json
git commit -m "feat(web): the repertoire card, a board and one next step (R-241, R-243, #412)"
```

---

### Task 7: My repertoires: sections and filter (web-dev) - UX

Owner questions 4 (filter persistence), 5 (desktop columns) and 6 (empty sections) decide this task; the plan builds URL-only, two columns from `md`, and hidden empty sections with the existing side line.

**Files:**
- Modify: `apps/web/src/lib/routes.ts` (+ its test), `apps/web/src/app/repertoires/repertoire-list.tsx` (+ test), `apps/web/src/app/repertoires/(list)/page.tsx` (+ test)
- Create: `apps/web/src/app/repertoires/side-filter.tsx` (+ test)

- [ ] **Step 1: Failing route tests** (in the routes test file)

```ts
describe('My repertoires side filter', () => {
  it('reads White, Black or none', () => {
    expect(readRepertoiresQuery({ side: 'white' }).side).toBe('white');
    expect(readRepertoiresQuery({ side: 'black' }).side).toBe('black');
    expect(readRepertoiresQuery({}).side).toBeNull();
    expect(readRepertoiresQuery({ side: 'green' }).side).toBeNull();
  });

  it('links each choice', () => {
    expect(repertoiresListPath(null)).toBe('/repertoires');
    expect(repertoiresListPath('white')).toBe('/repertoires?side=white');
  });
});
```

- [ ] **Step 2: Implement** in `routes.ts`:

```ts
const SIDE_PARAM = 'side';
const sideParam = sideSchema.nullable().catch(null);

export const readRepertoiresQuery = (
  params: SearchParams,
): { readonly deleted: boolean; readonly side: Side | null } => ({
  deleted: flag.parse(params[DELETED_PARAM]),
  side: sideParam.parse(params[SIDE_PARAM] ?? null),
});

/** My repertoires filtered to `side`, or all of them (R-242). */
export const repertoiresListPath = (side: Side | null): string =>
  side === null ? ROUTES.repertoires : `${ROUTES.repertoires}?${SIDE_PARAM}=${side}`;
```

(If `params[SIDE_PARAM]` can be an array, parse its first value as the other readers in the file do.) Run the route tests: PASS.

- [ ] **Step 3: Failing component tests** for `SideFilter` and `RepertoireList`

`side-filter.test.tsx`: the `navigation` named "Side" has three links All, White, Black to `/repertoires`, `/repertoires?side=white`, `/repertoires?side=black`; the chosen one has `aria-current="true"`, the others none.

`repertoire-list.test.tsx` (replace the side-section tests; build cards with the Task 6 `card` helper):

1. With a review card and a plain card: the region "Needs you today" holds the review card, the region "Up to date" the plain one, in that order on the page.
2. Within "Needs you today" the cards keep the given order (review first, then learn).
3. With no card needing anything, there is no "Needs you today" region (owner question 6).
4. `side="white"` shows only White cards; with no White card, "No White repertoire yet." and no section.
5. No card at all: "You have no repertoires yet." and no filter.
6. Teaching material shows under "Up to date".

- [ ] **Step 4: Implement** `side-filter.tsx`

```tsx
import { SIDES, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { JSX } from 'react';
import { repertoiresListPath } from '../../lib/routes';

/** The sunken track, 44px high: full width on a phone, its own width from sm (Task 0). */
const TRACK = 'flex rounded-control bg-sunken sm:self-start';

/**
 * A segment is the whole 44px target; its 4px transparent border, with the
 * fill clipped to the padding box, insets the chosen one's surface pill in
 * the track. The chosen one's 1px border-strong edge (inset-ring, 3:1 on
 * sunken) carries the choice, not the near-white fill alone.
 */
const SEGMENT =
  'flex min-h-touch flex-1 items-center justify-center rounded-control border-4 border-transparent bg-clip-padding px-3 text-sm font-semibold text-fg-muted sm:min-w-28 sm:flex-none aria-[current=true]:bg-surface aria-[current=true]:text-fg aria-[current=true]:inset-ring aria-[current=true]:inset-ring-border-strong';

/** All / White / Black on My repertoires (R-242): links, so the server filters. */
export function SideFilter({ side }: { readonly side: Side | null }): JSX.Element {
  const t = useTranslations('repertoires.list');
  const choices: readonly (Side | null)[] = [null, ...SIDES];
  return (
    <nav aria-label={t('filter')} className={TRACK}>
      {choices.map((choice) => (
        <Link
          key={choice ?? 'all'}
          href={repertoiresListPath(choice)}
          aria-current={choice === side ? 'true' : undefined}
          className={SEGMENT}
        >
          {choice === null ? t('all') : t(choice)}
        </Link>
      ))}
    </nav>
  );
}
```

and rewrite `repertoire-list.tsx`:

```tsx
import { needsYouToday, type Side } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import { useId, type JSX } from 'react';
import type { RepertoireCardData } from '../../server/repertoire-cards';
import { RepertoireCard } from '../repertoire-card/repertoire-card';
import { SideFilter } from './side-filter';

const EMPTY_KEY = { white: 'emptyWhite', black: 'emptyBlack' } as const;

const needsYou = (card: RepertoireCardData): boolean =>
  card.training !== null && needsYouToday(card.training);

function Section({ title, cards, now }: {
  readonly title: string; readonly cards: readonly RepertoireCardData[]; readonly now: Date;
}): JSX.Element | null {
  const titleId = useId();
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {cards.map((card) => <RepertoireCard key={card.id} card={card} now={now} />)}
      </ul>
    </section>
  );
}

/**
 * My repertoires (R-242): the side filter, then "Needs you today" and "Up
 * to date", each in the cards' order (R-207, R-145), teaching material
 * last (owner question 3).
 */
export function RepertoireList({ cards, side, now }: {
  readonly cards: readonly RepertoireCardData[]; readonly side: Side | null; readonly now: Date;
}): JSX.Element {
  const t = useTranslations('repertoires.list');
  if (cards.length === 0) return <p className="text-fg-muted">{t('empty')}</p>;
  const shown = side === null ? cards : cards.filter((card) => card.side === side);
  return (
    <div className="flex flex-col gap-4">
      <SideFilter side={side} />
      {shown.length === 0 && side !== null ? (
        <p className="text-fg-muted">{t(EMPTY_KEY[side])}</p>
      ) : null}
      <Section title={t('needsYou')} cards={shown.filter(needsYou)} now={now} />
      <Section title={t('upToDate')} cards={shown.filter((c) => !needsYou(c))} now={now} />
    </div>
  );
}
```

Page: `RepertoiresPage` reads `const account = await requireOnboarded(); const cards = await repertoireCards(account);`, `const { deleted, side } = readRepertoiresQuery(await searchParams);`, `empty = cards.length === 0`, renders `<RepertoireList cards={cards} side={side} now={new Date()} />`, and changes `main`'s `gap-8` to `gap-4` (spec decision 12). Update `(list)/page.test.tsx` for the new loader mock.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/repertoires` and `pnpm --filter @mychess/web exec vitest run src/lib`
Expected: PASS. Remove `SideKing` and its test if nothing imports it any more (knip).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): My repertoires by what needs you today, with a side filter (R-242, #412)"
```

---

### Task 8: Today uses the card (web-dev) - UX

Owner questions 7 (sections on Today) and 8 (assignee rows) decide this task; the plan gives Today the card only, in R-221 order, and keeps "Assigned to N" on teaching cards (which Today never shows).

**Files:**
- Modify: `apps/web/src/server/today-page.ts` (+ test), `apps/web/src/app/today/repertoire-rows.tsx` (+ test), `apps/web/src/app/today/today-view.tsx` (+ test), `apps/web/src/i18n/messages/en.json`

- [ ] **Step 1: Failing tests.** `today-page.test.ts`: `todayPage` returns `cards` (the `repertoireCards` cards whose `training` is not null, in their order) instead of `rows`; `pageRows` and its tests are deleted (the card loader joins the facts now). `repertoire-rows.test.tsx`: the section named "My repertoires" lists one `RepertoireCard` per card (a listitem holding the name link), Review N and Learn N new per card, none for a paused one. `today-view.test.tsx`: `heroState` gets `rows: cards.length`; no list when there is no card.

- [ ] **Step 2: Implement.** `TodayPage.rows` becomes `cards: readonly RepertoireCardData[]`; `todayPage` reads `repertoireCards(account)` and `todayAssignments(account)` for `offers` only (drop `assigned` from `TodayAssignments` if nothing else reads it). `RepertoireRows`:

```tsx
export function RepertoireRows({ cards, now }: {
  readonly cards: readonly RepertoireCardData[]; readonly now: Date;
}): JSX.Element {
  const t = useTranslations('today');
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} className="text-xl font-bold">{t('repertoires')}</h2>
      <ul className="flex flex-col gap-3">
        {cards.map((card) => <RepertoireCard key={card.id} card={card} now={now} />)}
      </ul>
    </section>
  );
}
```

(no wrapping `CARD`, spec decision 11). `TodayView` passes `now={new Date()}` from the page. Remove `today.review` and `today.learn` from the catalogue, and `RowAction`, `Progress`, `RepertoireRow` from `repertoire-rows.tsx`.

- [ ] **Step 3: Run the tests**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/today` and `pnpm --filter @mychess/web exec vitest run src/server/today-page.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): Today's list uses the repertoire card (R-244, #412)"
```

---

### Task 9: Loading skeletons (web-dev) - UX

**Files:**
- Modify: `apps/web/src/app/repertoires/(list)/loading.tsx` (+ its test, if any)

- [ ] **Step 1: Failing test:** the loading page draws, hidden, a filter block (`h-11`, 44px) and three card blocks (`h-[212px] md:h-[190px]`), and keeps the busy `main` and the late "Loading" line.
- [ ] **Step 2: Implement:** `CardSkeletons sizes={['h-11 w-full sm:w-84', 'h-[212px] w-full md:h-[190px]', 'h-[212px] w-full md:h-[190px]', 'h-[212px] w-full md:h-[190px]']}` in place of today's sizes (heights measured by Task 0: the filter 44px and its own width from `sm`, three segments of `min-w-28`, 336px (`w-84`); a card with a button 212px on a phone, 190px from `md`).
- [ ] **Step 3: Run, then commit** `feat(web): My repertoires' loading state in the card's shape (#412)`.

---

### Task 10: E2E (qa)

**Files:**
- Modify: `apps/web/e2e/support/today.ts`, `apps/web/e2e/support/repertoires.ts`, `apps/web/e2e/coach-screens.spec.ts`, `apps/web/e2e/home.spec.ts`
- Create: `apps/web/e2e/repertoire-cards.spec.ts`

- [ ] **Step 1: Helpers.** In `support/today.ts`, `rowAction(row, messages, review?)` matches `messages.repertoireCard.review` with the count, else `anyCount`-style `messages.repertoireCard.learnNew` with any number. `todayRow` still finds the listitem by its name link. In `support/repertoires.ts` add:

```ts
/** A My repertoires section, "Needs you today" or "Up to date". */
export const listSection = (page: Page, title: string): Locator =>
  page.getByRole('region', { name: title, exact: true });

/** The card of `name` on My repertoires or Today: the list item with its name link. */
export const repertoireCard = (scope: Locator | Page, name: string): Locator =>
  scope.getByRole('listitem').filter({ has: scope.getByRole('link', { name, exact: true }) });
```

- [ ] **Step 2: Update journeys.** `coach-screens.spec.ts`: its `repertoireCard` becomes the shared helper (the meta text is outside the link now). `home.spec.ts`: "Learn" without a count becomes "Learn N new". Run the touched specs locally.
- [ ] **Step 3: New `@mobile` journey `repertoire-cards.spec.ts`** on the persona seeds (`docs/personas/`): a player with one repertoire due and one up to date opens My repertoires; the due one is under "Needs you today" with "Review N" and a board thumbnail (`.board-thumb` inside the card), the other under "Up to date" without a button; White filter hides the Black one and marks White `aria-current`; All brings it back; Review N opens `/training?mode=review&repertoire=<id>`; after reviewing, back on My repertoires, that card is under "Up to date"; on Today the same card shows (R-244). Use a throwaway account only if the seeds lack the shape, and delete it afterwards.
- [ ] **Step 4: Run** `pnpm --filter @mychess/web exec playwright test repertoire-cards coach-screens home` against the local stack. Expected: PASS on desktop and Pixel 7.
- [ ] **Step 5: Commit** `test(e2e): repertoire cards on My repertoires and Today (#412)`.

---

### Task 11: Sign-off (ux-designer) - UX

- [ ] **Step 1:** Screenshots at 375x667, 390x844 and 1280x800, light and dark: My repertoires (both sections, All / White / Black, a long name, an empty repertoire, a paused and an overdue assignment, teaching material), Today (hero and cards), the loading state.
- [ ] **Step 2:** Measure the height note's rows; record cards visible per screen at 375x667 and 390x844.
- [ ] **Step 3:** Keyboard pass (card focus ring on the whole card; tab order name then button), 200% zoom (no sideways scroll), forced colours (the thumbnail may vanish: the card still reads), contrast of the filter's chosen segment and of the filled button on `surface`; add rows to the contrast table in `docs/design/README.md`.
- [ ] **Step 4:** Findings go back to web-dev as fixes; sign off when none is left. The lead commits screenshots' notes with Task 12.

---

### Task 12: Docs and close (lead)

- [ ] **Step 1:** `docs/design/repertoire-screen.md` section 1: already rewritten with the spec (2026-11-30); correct it to what was built and signed off, and replace each "provisional" note by the owner's answer.
- [ ] **Step 2:** `docs/design/README.md`, Today: the list is the repertoire card (R-244); the sign-off notes and measurements.
- [ ] **Step 3:** `docs/CONTEXT.md`: add **Split position**: "The position a Repertoire's card shows (R-241): chapter 1's main line up to its first branch, else its last position; the start position for an empty Repertoire."
- [ ] **Step 4:** Commit `docs: repertoire cards (#412)`, push; CI green.
- [ ] **Step 5:** `mp-code-review` on the slice's diff, `improve-codebase-architecture` on its files (owner picks follow-ups), `retro`; close #412 with the commit range and CI run.

---

## Self-review

- R-241: Tasks 1, 2, 4, 5, 6. R-242: Tasks 3, 7. R-243: Tasks 3, 6. R-244: Task 8. Kept facts: Task 6 (tag, coach, deadline, badges, bar and line, "Assigned to N"). Phone and desktop, both themes: Tasks 0, 11. Docs: Task 12.
- Names used across tasks: `splitPosition`, `boardPieces`, `BoardPiece`, `repertoireToLearn`, `TodayRow.toLearn`, `needsYouToday`, `RepertoireCardData`, `CardTraining`, `cardsOf`, `repertoireCards`, `trainingDay`, `ownRepertoires`, `assignedListItems`, `BoardThumbnail`, `RepertoireCard`, `useCardMeta`, `SideFilter`, `repertoiresListPath`, `listSection`, `repertoireCard` (E2E).
