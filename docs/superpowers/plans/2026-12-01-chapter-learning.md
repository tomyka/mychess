# Chapter Learning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Learning new moves happens one chapter at a time with a "chapters a day" limit, the repertoire page opens on a move-free chapter list, the desktop bar carries Learn variation, and "I know this" is gone (#425, spec `docs/superpowers/specs/2026-12-01-chapter-learning-design.md`).

**Architecture:** A new pure module `packages/chess/src/training/chapter-learning.ts` owns R-269 to R-271 (which chapter is in progress, whether a chapter may start, continue or is refused). The training day (`LearnDay`) gains the player's open chapter per repertoire, and its `Allowance` counts chapters started today instead of moves taught. The database keeps one `chapter_learning` row per started chapter; the row is written in the same transaction that records a learned move (so a chapter is "in progress from its first taught move", Section 1 of the brainstorm, and no GET has a side effect). The web layer reads one answer per chapter (`chapterLearnStates`) and renders it.

**Tech Stack:** TypeScript, ts-fsrs, zod, Drizzle ORM + drizzle-kit (Postgres), Next.js App Router, next-intl, vitest, fast-check, Playwright.

---

## Decisions this plan takes (spec ambiguities resolved)

1. **When the chapter record is created.** The spec says "the start action ... saves the record". There is no server action that starts a learn session today: the training page is a GET that reads a snapshot, and the browser posts learned moves to `POST /api/training/results`. Creating the row on a GET would be a side effect; creating it on a separate POST would let a player "start" a chapter without learning anything. This plan creates the row in `recordResults` when the first learned move of a chapter arrives, and the training page only *reads* `canLearn` to choose what to show. This matches R-270 as approved in the brainstorm ("in progress from its first taught move").
2. **A learned result names its chapter.** `trainingResultSchema` gains an optional `chapterId` (sent by the learn drill from `LearnLine.chapterId`). A learned result without one (an old browser tab) is recorded as before and starts no chapter.
3. **Recording never refuses a learned move because of the lock.** Results arrive asynchronously and may be replayed; the lock is enforced where learning starts (`canLearn` on the page and on the training screen). If a learned result names a chapter while another chapter is genuinely in progress, the move is recorded and no row is written.
4. **Refusal reasons are message-catalogue keys** (`training.chapter.inProgress`, `training.chapter.noneLeftToday`, `training.chapter.nothingNew`), like `TRAINING_REFUSALS`.
5. **The list view is a screen-state field**, `view: 'list' | 'chapter'`, not `chapterId: null`, because `chapterId: null` already means "a repertoire with no chapters" (R-111's first-move builder).
6. **Migration 0025's `DELETE FROM "repertoire_training_settings"` is a deliberate full wipe.** At the time the table held only each repertoire's own `new_per_day`, which R-269 does not carry over to chapters a day, so deleting every row loses nothing else and lets 0026 add the NOT NULL `chapters_per_day` column. A later migration must not copy this pattern once the table holds other settings.
7. **Completion is player-wide.** A Review belongs to the player and the move key, whichever repertoire taught it, so a learn pass of one repertoire can track the last moves of another repertoire's open chapter. `recordResults` therefore ends, in the same transaction, by completing every open row of the player whose chapter now reads complete (`completedOpenChapters`); otherwise a later edit adding moves to that chapter would read it in progress again without a start and lock the repertoire's other chapters (R-271). The browser's `withLearned` closes the same chapters with the same function.

## File map

**Create**
- `packages/chess/src/training/chapter-learning.ts` (+ `.test.ts`): R-269 to R-271 rules.
- `packages/db/src/training/chapter-learning.ts`: reads and the in-transaction write.
- `packages/db/test/chapter-learning.test.ts`: repository tests.
- `packages/db/migrations/0024_chapter_learning.sql` (Task 3), `0025_reset_repertoire_new_per_day.sql` (custom, Task 6), `0026_chapters_per_day.sql` (Task 6): all through drizzle-kit.
- `apps/web/src/app/repertoire-view/learn-chapter-button.tsx` (+ `.test.tsx`).
- `apps/web/src/app/repertoire-view/chapter-heading.tsx` (+ `.test.tsx`): "All chapters" back link, title, progress.

**Modify (main ones)**
- `packages/chess/src/training/{allowance,learn-plan,learn-outlook,training-day,today-rows,training,answers,learn}.ts`, `packages/chess/src/index.ts`.
- `packages/domain/src/{training,training-results,index}.ts`; delete `know-scope.ts`.
- `packages/db/src/schema/accounts.ts`, `packages/db/src/training-schema.ts`, `packages/db/src/training/{results,snapshot,settings,reviews}.ts`, `packages/db/src/index.ts`; delete `training/know.ts`.
- `apps/web/src/app/repertoire-view/{screen-state,repertoire-panel,chapter-list,chapter-row,board-row,repertoire-shell,summary-line,test-training}.ts(x)`; delete `know-this.tsx`, `know-choice.tsx`, `train-here.tsx`, `learn-link.tsx`, `bar-position.tsx` and their tests; delete `apps/web/src/app/repertoires/know-actions.ts`.
- `apps/web/src/server/training.ts`, `apps/web/src/lib/{day-codec,training-day,routes}.ts`, `apps/web/src/app/training/*` (learn drill result chapter id, empty panel), `apps/web/src/app/today/*`, `apps/web/src/app/repertoire-card/repertoire-card.tsx`, `apps/web/src/app/settings/{training-form,actions}.tsx|ts`, `apps/web/src/i18n/messages/en.json`.
- E2E: `apps/web/e2e/{training-learn,repertoire-clarity,today,repertoire-cards,settings,training-per-repertoire}.spec.ts`, `apps/web/e2e/support/training-cast.ts`; delete `training-know.spec.ts`.
- Docs: `docs/owner-rulings.md`, `docs/CONTEXT.md`, `docs/design/repertoire-screen.md`.

## Commands used throughout

- Chess/domain one file: `pnpm --filter @mychess/chess exec vitest run <path relative to packages/chess>` (same for `@mychess/domain`).
- DB one file (Docker running): `pnpm --filter @mychess/db exec vitest run test/<name>.test.ts`.
- Web one file: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts <file>`.
- Before each commit: `pnpm format:check && pnpm lint && pnpm typecheck` plus the changed packages' suites (`pnpm test:unit`, `pnpm test:db`, `pnpm test:component`, one at a time).
- Never edit gate config. A new test file sits beside its source (chess, domain, web) or in `packages/db/test/`, so an existing vitest project runs it.

---

### Task 1: Rulings and domain language (owner: lead)

**Files:**
- Modify: `docs/owner-rulings.md` (append after R-268)
- Modify: `docs/CONTEXT.md`

- [ ] **Step 1: Append R-269 to R-275** to `docs/owner-rulings.md`, verbatim from the spec's "Owner decisions" list, each in the file's form, for example:

```markdown
- **R-269** (#425, 2026-12-01): The daily new-move limit becomes "Chapters a day": 0-5, default 1, a player default plus an optional number per repertoire (the R-238 shape); 0 means review only for that repertoire. Starting a chapter uses one; continuing the chapter in progress uses none. Existing "new moves a day" values are not carried over. A learn session teaches the whole chapter's new moves, with no daily cut. Supersedes the new-move limit of R-62, R-146 and R-238's number, and R-144's daily cut.
- **R-270** (#425, 2026-12-01): Per player and repertoire at most one chapter is in progress: from its first move taught by a learn pass until it has no untracked own-side new moves (R-181). While one is in progress no other chapter of that repertoire can start learning; the page names the chapter to finish. A move tracked through a transposition never starts or locks a chapter.
- **R-271** (#425, 2026-12-01): A coach edit that adds moves to a completed chapter does not reopen it; Learn variation starts it again and uses a chapter of the day's limit. An edit that removes a chapter's last untracked moves completes it.
- **R-272** (#425, 2026-12-01): Learning starts at chapter scope only: "Learn N today" and "Learn this line" are removed. Supersedes R-206's line half and R-264's Learn today.
- **R-273** (#425, 2026-12-01): Today's hero, Today's rows and the repertoire cards keep a Learn button, "Learn 1 chapter": it starts the repertoire's chapter in progress, else its next chapter in chapter order with untracked new moves, when the day's limit allows; R-145 still picks the hero's repertoire. The learn session's header names the chapter. Refines R-221, R-239, R-243.
- **R-274** (#425, 2026-12-01): "I know this" is removed everywhere (move, line and chapter choices, the confirmation, "Learn again"). Supersedes R-58, R-147, R-227. Moves already skipped keep their Reviews and count as skipped for the coach until first graded (R-151, R-178).
- **R-275** (#425, 2026-12-01): The repertoire page opens on the chapter list (summary, then chapter rows with progress) with no move list; opening a chapter shows "All chapters", its title and progress, then its moves. Review N for the whole repertoire stays the panel's one filled button (R-264). On a desktop the bar under the board holds the step buttons and "Learn variation (N)" only. Below `lg` the layout is unchanged but for these rules; Learn variation sits under the move list. Build mode navigates the same way. Amends R-253, supersedes R-263.
```

Strike through superseded rulings the way the file already does for superseded ones (`~~**R-n**~~` form, check an existing example with `grep -n "~~\*\*R-" docs/owner-rulings.md`) only where fully superseded: R-58, R-147, R-227, R-263. Add "(amended by R-269)" style notes to R-62, R-144, R-146, R-206, R-238, R-239, R-243, R-253, R-264.

- [ ] **Step 2: CONTEXT.md.** Add terms:

```markdown
**Chapter in progress**: the one chapter of a repertoire whose learning a player started (its first move taught by a learn pass) and that still has untracked own-side new moves (R-270). While it exists, no other chapter of that repertoire starts learning.
**Chapters a day**: the daily learning limit (R-269): how many chapters a player may start learning per repertoire per day. Continuing the chapter in progress uses none.
```

Remove or mark obsolete the "I know this" / "Learn again" / "Skipped" entries: keep **Skipped** (old Reviews still carry it) with the note "only Reviews made before R-274".

- [ ] **Step 3: Check the rulings test still passes**

Run: `pnpm --filter @mychess/db exec vitest run test/owner-rulings.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add docs/owner-rulings.md docs/CONTEXT.md
git commit -m "docs: rulings R-269 to R-275, chapter learning (#425)"
```

---

### Task 2: The chapter-learning rules (owner: chess-dev)

**Files:**
- Create: `packages/chess/src/training/chapter-learning.ts`
- Create: `packages/chess/src/training/chapter-learning.test.ts`
- Modify: `packages/chess/src/training/training.ts` (exports), `packages/chess/src/index.ts` (exports)

- [ ] **Step 1: Write the failing tests**

```ts
// packages/chess/src/training/chapter-learning.test.ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importPgn } from '../pgn/import-pgn';
import type { RepertoireGraph, Side } from '../repertoire/graph';
import {
  canLearn,
  CHAPTER_REFUSALS,
  chapterToLearn,
  inProgress,
  untrackedIn,
} from './chapter-learning';

function graph(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

// Chapter 1 and chapter 2 share 1. e4 e5 2. Nf3 Nc6 3. Bc4.
const italian = graph(
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *',
  'white',
);
const [first, second] = italian.chapters.map((c) => c.id);
const R = 'rep-1';
const none = new Set<string>();

const facts = (over: Partial<Parameters<typeof canLearn>[0]> = {}) => ({
  graph: italian,
  repertoireId: R,
  chapterId: first ?? '',
  tracked: none,
  open: new Map<string, string>(),
  startsLeft: 1,
  ...over,
});

describe('untrackedIn', () => {
  it('lists the chapter own moves no Review tracks', () => {
    expect(untrackedIn(italian, first ?? '', none)).toHaveLength(4);
    const all = new Set(untrackedIn(italian, first ?? '', none));
    expect(untrackedIn(italian, first ?? '', all)).toEqual([]);
  });
});

describe('inProgress', () => {
  it('is the open chapter while it has untracked moves', () => {
    const open = new Map([[R, first ?? '']]);
    expect(inProgress(italian, R, open, none)).toBe(first);
  });

  it('is none once the open chapter has nothing untracked (R-271)', () => {
    const open = new Map([[R, first ?? '']]);
    const all = new Set(untrackedIn(italian, first ?? '', none));
    expect(inProgress(italian, R, open, all)).toBeNull();
  });

  it('is none when the open chapter no longer exists', () => {
    expect(inProgress(italian, R, new Map([[R, 'gone']]), none)).toBeNull();
  });

  it('is none without an open chapter, whatever is tracked (transposition)', () => {
    const shared = new Set(untrackedIn(italian, second ?? '', none).slice(0, 3));
    expect(inProgress(italian, R, new Map(), shared)).toBeNull();
  });
});

describe('canLearn', () => {
  it('starts a chapter when nothing is in progress and starts are left', () => {
    expect(canLearn(facts())).toEqual({
      ok: true,
      value: { kind: 'start', count: 4 },
    });
  });

  it('continues the chapter in progress even with no starts left', () => {
    const open = new Map([[R, first ?? '']]);
    expect(canLearn(facts({ open, startsLeft: 0 }))).toEqual({
      ok: true,
      value: { kind: 'continue', count: 4 },
    });
  });

  it('refuses another chapter while one is in progress (R-270)', () => {
    const open = new Map([[R, first ?? '']]);
    expect(canLearn(facts({ open, chapterId: second ?? '' }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.inProgress, chapterId: first },
    });
  });

  it('refuses a start once the day has no starts left (R-269)', () => {
    expect(canLearn(facts({ startsLeft: 0 }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.noneLeftToday },
    });
  });

  it('refuses a chapter with nothing new before anything else', () => {
    const all = new Set(untrackedIn(italian, first ?? '', none));
    const open = new Map([[R, second ?? '']]);
    expect(canLearn(facts({ tracked: all, open, startsLeft: 0 }))).toEqual({
      ok: false,
      refusal: { reason: CHAPTER_REFUSALS.nothingNew },
    });
  });

  it('never lets two chapters be learnable while one is in progress', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 0, max: 5 }), (openFirst, startsLeft) => {
        const open = new Map([[R, (openFirst ? first : second) ?? '']]);
        const learnable = italian.chapters.filter(
          (c) => canLearn(facts({ open, startsLeft, chapterId: c.id })).ok,
        );
        expect(learnable).toHaveLength(1);
      }),
    );
  });
});

describe('chapterToLearn', () => {
  it('is the chapter in progress first', () => {
    const open = new Map([[R, second ?? '']]);
    expect(chapterToLearn(italian, R, open, none)).toBe(second);
  });

  it('is the first chapter in order with untracked moves otherwise', () => {
    const done = new Set(untrackedIn(italian, first ?? '', none));
    expect(chapterToLearn(italian, R, new Map(), none)).toBe(first);
    expect(chapterToLearn(italian, R, new Map(), done)).toBe(second);
  });

  it('is none when every chapter is tracked', () => {
    const all = new Set(
      italian.chapters.flatMap((c) => untrackedIn(italian, c.id, none)),
    );
    expect(chapterToLearn(italian, R, new Map(), all)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/training/chapter-learning.test.ts`
Expected: FAIL, "Cannot find module './chapter-learning'".

- [ ] **Step 3: Implement**

```ts
// packages/chess/src/training/chapter-learning.ts
/**
 * Chapter learning (R-269, R-270, R-271): a player learns one chapter of a
 * repertoire at a time. A chapter is in progress from its first move a
 * learn pass taught (the open chapter the training day holds) until it has
 * no untracked own-side moves; while it is, no other chapter of that
 * repertoire may start, and starting one uses a chapter of the day's
 * Allowance. The one place these rules live.
 */
import { ok, refuse, type Result } from '../result';
import type { RepertoireGraph } from '../repertoire/graph';
import { scopeKeys } from './scope';

/** Why a chapter cannot be learned now: message-catalogue keys. */
export const CHAPTER_REFUSALS = {
  /** Another chapter of the repertoire is in progress (R-270). */
  inProgress: 'training.chapter.inProgress',
  /** The day's chapters are used (R-269). */
  noneLeftToday: 'training.chapter.noneLeftToday',
  /** Every own move of the chapter is tracked. */
  nothingNew: 'training.chapter.nothingNew',
} as const;

export type ChapterRefusal =
  | {
      readonly reason: typeof CHAPTER_REFUSALS.inProgress;
      /** The chapter to finish first. */
      readonly chapterId: string;
    }
  | {
      readonly reason:
        | typeof CHAPTER_REFUSALS.noneLeftToday
        | typeof CHAPTER_REFUSALS.nothingNew;
    };

/** Learning a chapter now: starting it or continuing it, and its new moves. */
export interface ChapterLearn {
  readonly kind: 'start' | 'continue';
  /** The chapter's untracked own moves: what a session of it teaches. */
  readonly count: number;
}

export type ChapterLearnState = Result<ChapterLearn, ChapterRefusal>;

/** The chapter's own moves no Review tracks, each once, in line order. */
export const untrackedIn = (
  graph: RepertoireGraph,
  chapterId: string,
  tracked: ReadonlySet<string>,
): string[] =>
  scopeKeys({ kind: 'chapter', graph, chapterId }).filter(
    (key) => !tracked.has(key),
  );

const holds = (graph: RepertoireGraph, chapterId: string): boolean =>
  graph.chapters.some((c) => c.id === chapterId);

/**
 * The repertoire's chapter in progress: its open chapter while the graph
 * still holds it and it has untracked moves (R-270, R-271); else null.
 */
export function inProgress(
  graph: RepertoireGraph,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
  tracked: ReadonlySet<string>,
): string | null {
  const chapterId = open.get(repertoireId);
  if (chapterId === undefined || !holds(graph, chapterId)) return null;
  return untrackedIn(graph, chapterId, tracked).length > 0 ? chapterId : null;
}

/**
 * The chapter a learn session of the repertoire teaches: the one in
 * progress, else the first in chapter order with untracked moves (R-273);
 * null when every chapter is tracked.
 */
export function chapterToLearn(
  graph: RepertoireGraph,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
  tracked: ReadonlySet<string>,
): string | null {
  const current = inProgress(graph, repertoireId, open, tracked);
  if (current !== null) return current;
  const next = graph.chapters.find(
    (c) => untrackedIn(graph, c.id, tracked).length > 0,
  );
  return next?.id ?? null;
}

/** What `canLearn` decides from. */
export interface ChapterFacts {
  readonly graph: RepertoireGraph;
  readonly repertoireId: string;
  readonly chapterId: string;
  readonly tracked: ReadonlySet<string>;
  /** The open chapter by repertoire id (the stored, uncompleted row). */
  readonly open: ReadonlyMap<string, string>;
  /** Chapters the repertoire may still start today (`allowanceLeft`). */
  readonly startsLeft: number;
}

/**
 * May the player learn `chapterId` now (R-269, R-270)? Nothing new
 * refuses first; the chapter in progress continues whatever the day's
 * limit; another chapter in progress refuses; a start needs a chapter
 * left today.
 */
export function canLearn(facts: ChapterFacts): ChapterLearnState {
  const { graph, repertoireId, chapterId, tracked, open, startsLeft } = facts;
  const count = untrackedIn(graph, chapterId, tracked).length;
  if (count === 0) return refuse(CHAPTER_REFUSALS.nothingNew);
  const current = inProgress(graph, repertoireId, open, tracked);
  if (current === chapterId) return ok({ kind: 'continue', count });
  if (current !== null)
    return refuse(CHAPTER_REFUSALS.inProgress, { chapterId: current });
  if (startsLeft <= 0) return refuse(CHAPTER_REFUSALS.noneLeftToday);
  return ok({ kind: 'start', count });
}
```

Check `refuse`'s overloads in `packages/chess/src/result.ts` (lines 17-30): `refuse(reason)` and `refuse(reason, detail)`. If the typed overload does not narrow to `ChapterRefusal`, annotate the return (`return refuse(...) satisfies ChapterLearnState`); never cast.

- [ ] **Step 4: Export** from `packages/chess/src/training/training.ts` and `packages/chess/src/index.ts`, next to the allowance exports:

```ts
export {
  canLearn,
  CHAPTER_REFUSALS,
  chapterToLearn,
  inProgress,
  untrackedIn,
} from './chapter-learning';
export type {
  ChapterFacts,
  ChapterLearn,
  ChapterLearnState,
  ChapterRefusal,
} from './chapter-learning';
```

- [ ] **Step 5: Run tests**

Run: `pnpm --filter @mychess/chess exec vitest run src/training/chapter-learning.test.ts`
Expected: PASS. Then `pnpm --filter @mychess/chess typecheck`.

- [ ] **Step 6: Commit**

```bash
git add packages/chess/src/training/chapter-learning.ts packages/chess/src/training/chapter-learning.test.ts packages/chess/src/training/training.ts packages/chess/src/index.ts
git commit -m "feat(chess): chapter learning rules, one chapter in progress (#425)"
```

Note for knip: the new exports are unused until Task 4. If the dead-code gate is run between tasks, it will report them; that is expected until Task 4 lands. Do not add ignores.

---

### Task 3: The `chapter_learning` table and its repository (owner: backend-dev)

**Files:**
- Modify: `packages/db/src/training-schema.ts` (new table)
- Create: `packages/db/src/training/chapter-learning.ts`
- Modify: `packages/db/src/training/results.ts`, `packages/db/src/index.ts`
- Modify: `packages/domain/src/training-results.ts` (optional `chapterId`)
- Create: `packages/db/test/chapter-learning.test.ts`
- Generated: `packages/db/migrations/0024_<name>.sql` + `meta/`

- [ ] **Step 1: Domain: a learned result may name its chapter.** In `packages/domain/src/training-results.ts`, add to `trainingResultSchema`:

```ts
    /** The chapter whose learn pass taught a learned move (R-270); absent on graded results. */
    chapterId: z.string({ error }).min(1, { error }).max(20, { error }).optional(),
```

Add a test in `packages/domain/src/training-results.test.ts`: a learned result with `chapterId: 'c1'` parses and keeps it; one with `chapterId: ''` is refused with `TRAINING_REFUSALS.badBatch`. Run `pnpm --filter @mychess/domain exec vitest run src/training-results.test.ts`, expect PASS.

- [ ] **Step 2: Schema.** In `packages/db/src/training-schema.ts` (import `chapters` from `./schema`, `foreignKey`, `uniqueIndex` from `drizzle-orm/pg-core`):

```ts
/**
 * A chapter a player started learning (R-269, R-270): written with its
 * first move a learn pass taught, completed when its last untracked own
 * move is learned. At most one open (uncompleted) row per player and
 * repertoire. Deleting the chapter deletes its rows.
 */
export const chapterLearning = pgTable(
  'chapter_learning',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    repertoireId: uuid('repertoire_id').notNull(),
    chapterId: text('chapter_id').notNull(),
    startedAt: at('started_at').notNull(),
    completedAt: at('completed_at'),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.repertoireId, t.chapterId, t.startedAt] }),
    foreignKey({
      columns: [t.repertoireId, t.chapterId],
      foreignColumns: [chapters.repertoireId, chapters.chapterId],
    }).onDelete('cascade'),
    uniqueIndex('chapter_learning_one_open')
      .on(t.playerId, t.repertoireId)
      .where(sql`${t.completedAt} is null`),
    index('chapter_learning_player_started_idx').on(t.playerId, t.startedAt),
  ],
);
```

- [ ] **Step 3: Generate the migration**

Run: `pnpm --filter @mychess/db exec drizzle-kit generate --name chapter_learning`
Expected: `packages/db/migrations/0024_chapter_learning.sql` creating `chapter_learning`, its FKs, the partial unique index and the index. Read it; do not edit it.

- [ ] **Step 4: Write the failing repository tests** in `packages/db/test/chapter-learning.test.ts`, using the same helpers the existing training tests use (open `packages/db/test/` training tests, e.g. the one that covers `recordResults`, to copy its setup: Testcontainers db from `global-setup.ts`, an account and a repertoire created through the testing helpers in `packages/db/src/testing`). Cases, each its own `it`:
  1. `recordResults` with a learned result carrying `chapterId` writes one open row for (player, repertoire, chapter) with `startedAt` = the clamped answer time.
  2. A second learned result in the same chapter writes no second row.
  3. A learned result naming chapter B while chapter A is open and not complete writes nothing for B; the move's Review is still created (status `applied`).
  4. Learning the chapter's last untracked own move sets `completedAt` to `now` in the same call.
  5. With chapter A's open row reading complete (all its moves tracked, e.g. by a seeded Review), a learned result in chapter B closes A (`completedAt` = now) and opens B.
  6. `openChapters(db, playerId)` returns `Map { repertoireId => chapterId }` for open rows only.
  7. `chaptersStartedBetween(db, playerId, from, to)` counts rows by repertoire with `startedAt` in `[from, to)`.
  8. Deleting the chapter (through the repertoire write path) deletes its rows.
  9. Inserting a second open row for the same player and repertoire directly fails (the partial unique index).

Run: `pnpm --filter @mychess/db exec vitest run test/chapter-learning.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 5: Implement the repository**

```ts
// packages/db/src/training/chapter-learning.ts
/**
 * Chapter learning as stored (R-269, R-270): the open chapter by
 * repertoire, the chapters started in a day, and the write a learned move
 * makes inside `recordResults`'s transaction. Chess decides what is in
 * progress (`inProgress`, `untrackedIn`); this module loads the facts and
 * writes. Every statement filters by the session player.
 */
import {
  inProgress,
  scopeKeys,
  untrackedIn,
  type RepertoireGraph,
} from '@mychess/chess';
import { and, count, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from '../client';
import { chapterLearning, reviews } from '../training-schema';

const openRowsSchema = z.array(
  z.object({ repertoireId: z.string(), chapterId: z.string() }),
);

/** The player's open chapter by repertoire id. */
export async function openChapters(
  db: Executor,
  playerId: string,
): Promise<Map<string, string>> {
  const rows = openRowsSchema.parse(
    await db
      .select({
        repertoireId: chapterLearning.repertoireId,
        chapterId: chapterLearning.chapterId,
      })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          isNull(chapterLearning.completedAt),
        ),
      ),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.chapterId]));
}

const startedRowsSchema = z.array(
  z.object({ repertoireId: z.string(), n: z.number().int() }),
);

/** Chapters the player started in [from, to), by repertoire (R-269). */
export async function chaptersStartedBetween(
  db: Executor,
  playerId: string,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const rows = startedRowsSchema.parse(
    await db
      .select({ repertoireId: chapterLearning.repertoireId, n: count() })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          gte(chapterLearning.startedAt, from),
          lt(chapterLearning.startedAt, to),
        ),
      )
      .groupBy(chapterLearning.repertoireId),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.n]));
}

const keyRowsSchema = z.array(z.object({ moveKey: z.string() }));

/** The chapter's own keys the player has a Review of. */
async function trackedOf(
  tx: Tx,
  playerId: string,
  graph: RepertoireGraph,
  chapterId: string,
): Promise<Set<string>> {
  const keys = scopeKeys({ kind: 'chapter', graph, chapterId });
  if (keys.length === 0) return new Set();
  const rows = keyRowsSchema.parse(
    await tx
      .select({ moveKey: reviews.moveKey })
      .from(reviews)
      .where(and(eq(reviews.playerId, playerId), inArray(reviews.moveKey, keys))),
  );
  return new Set(rows.map((r) => r.moveKey));
}

/** What one learned move tells chapter learning. */
export interface ChapterLearned {
  readonly playerId: string;
  readonly repertoireId: string;
  readonly graph: RepertoireGraph;
  readonly chapterId: string;
  /** When the move was learned: a new row starts then. */
  readonly at: Date;
  readonly now: Date;
}

const openOf = (playerId: string, repertoireId: string) =>
  and(
    eq(chapterLearning.playerId, playerId),
    eq(chapterLearning.repertoireId, repertoireId),
    isNull(chapterLearning.completedAt),
  );

/** Completes the repertoire's open row, if any. */
const closeOpen = (tx: Tx, playerId: string, repertoireId: string, now: Date) =>
  tx
    .update(chapterLearning)
    .set({ completedAt: now })
    .where(openOf(playerId, repertoireId));

/**
 * Opens `chapterId` unless another chapter is genuinely in progress
 * (plan decision 3); an open row of another chapter that reads complete
 * (R-271: a coach edit removed its last untracked moves) is closed first.
 * True when `chapterId` is the open chapter afterwards.
 */
async function openChapter(tx: Tx, learned: ChapterLearned): Promise<boolean> {
  const { playerId, repertoireId, graph, chapterId, at, now } = learned;
  const openId = (await openChapters(tx, playerId)).get(repertoireId);
  // The move just recorded may have been the open chapter's last: still its own.
  if (openId === chapterId) return true;
  if (openId !== undefined) {
    const trackedOpen = await trackedOf(tx, playerId, graph, openId);
    const scoped = new Map([[repertoireId, openId]]);
    if (inProgress(graph, repertoireId, scoped, trackedOpen) !== null) return false;
    await closeOpen(tx, playerId, repertoireId, now);
  }
  await tx
    .insert(chapterLearning)
    .values({ playerId, repertoireId, chapterId, startedAt: at });
  return true;
}

/**
 * After a learned move was recorded (its Review exists): opens its
 * chapter when nothing else is in progress (`openChapter`), then completes
 * that chapter once it has no untracked moves (R-270). Run inside
 * `recordResults`'s transaction.
 */
export async function noteChapterLearned(
  tx: Tx,
  learned: ChapterLearned,
): Promise<void> {
  const { playerId, repertoireId, graph, chapterId, now } = learned;
  if (!(await openChapter(tx, learned))) return;
  const tracked = await trackedOf(tx, playerId, graph, chapterId);
  if (untrackedIn(graph, chapterId, tracked).length === 0)
    await closeOpen(tx, playerId, repertoireId, now);
}
```

Add a test case for the last-move path: learning the open chapter's last untracked move completes the existing row and writes no second row (row count stays 1).

- [ ] **Step 6: Call it from `recordResults`.** In `packages/db/src/training/results.ts`:
  - Extend `Trained` with `readonly graph: RepertoireGraph;` and fill it in `trainedBy` (`graph: repertoire.graph`).
  - In `learn(...)`, after `rec.reviews.set(moveKey, review)`, when `result.chapterId !== undefined` and the repertoire is trained:

```ts
  const trained = rec.trained.get(repertoireId);
  if (chapterId !== undefined && trained !== undefined)
    await noteChapterLearned(rec.tx, {
      playerId: rec.playerId,
      repertoireId,
      graph: trained.graph,
      chapterId,
      at,
      now: rec.now,
    });
```

  (destructure `chapterId` from the `TrainingResult` parameter.) A `chapterId` the graph does not hold is ignored: guard with `trained.graph.chapters.some((c) => c.id === chapterId)` before the call, so the FK never fails on a stale tab.

- [ ] **Step 7: Export** `openChapters`, `chaptersStartedBetween` from `packages/db/src/index.ts` (and `chapterLearning` wherever the other training tables are exported for tests).

- [ ] **Step 8: Run tests**

Run: `pnpm --filter @mychess/db exec vitest run test/chapter-learning.test.ts` then `pnpm test:db`.
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add packages/db packages/domain/src/training-results.ts packages/domain/src/training-results.test.ts
git commit -m "feat(db): chapter_learning rows, written when a learned move is recorded (#425)"
```

---

### Task 4: Training day by chapters (owner: chess-dev; callers in db and web updated in the same task so the build stays green)

**Files:**
- Modify: `packages/chess/src/training/allowance.ts` (+ test)
- Modify: `packages/chess/src/training/learn-plan.ts` (+ test)
- Modify: `packages/chess/src/training/learn-outlook.ts` (+ test)
- Modify: `packages/chess/src/training/training-day.ts` (+ test)
- Modify: `packages/chess/src/training/today-rows.ts` (+ test)
- Modify: `packages/chess/src/training/training.ts`, `packages/chess/src/index.ts`
- Modify: `packages/db/src/training/snapshot.ts`
- Modify: `apps/web/src/server/training.ts`, `apps/web/src/lib/day-codec.ts`, `apps/web/src/lib/training-day.ts`, `apps/web/src/lib/routes.ts`, the learn drill that builds `LearnedMove`/results (`apps/web/src/app/training/` – find it with `grep -rn "kind: 'learned'" apps/web/src/app/training`)

- [ ] **Step 1: Allowance tests first.** Rewrite `allowance.test.ts` for the new shape:

```ts
import { describe, expect, it } from 'vitest';
import {
  allowanceLeft,
  allowanceOf,
  CHAPTERS_PER_DAY,
  dailyLimit,
  DEFAULT_CHAPTERS_PER_DAY,
  withStarted,
} from './allowance';

describe('Allowance (R-269)', () => {
  const a = allowanceOf({
    chaptersPerDay: 1,
    own: [['b', 3]],
    started: [['a', 1]],
  });

  it('defaults to one chapter a day, 0 to 5', () => {
    expect(DEFAULT_CHAPTERS_PER_DAY).toBe(1);
    expect(CHAPTERS_PER_DAY).toEqual({ min: 0, max: 5 });
  });

  it('takes a repertoire own number over the default', () => {
    expect(dailyLimit(a, 'a')).toBe(1);
    expect(dailyLimit(a, 'b')).toBe(3);
  });

  it('counts chapters started today and never goes below zero', () => {
    expect(allowanceLeft(a, 'a')).toBe(0);
    expect(allowanceLeft(a, 'b')).toBe(3);
    expect(allowanceLeft(withStarted(a, 'a'), 'a')).toBe(0);
    expect(allowanceLeft(withStarted(a, 'b'), 'b')).toBe(2);
  });
});
```

- [ ] **Step 2: Implement `allowance.ts`** (whole file):

```ts
/**
 * The Allowance (R-269): how many chapters a player may still start
 * learning today in one repertoire. Its daily limit is its own number from
 * Settings, else the player's default; the chapters it started today count
 * against it alone, and it never goes below zero. Continuing the chapter
 * in progress starts nothing. The one place these rules live.
 */

/** R-269: the range of a chapters-a-day setting, default and own alike. */
export const CHAPTERS_PER_DAY = { min: 0, max: 5 } as const;

/** R-269: the player's default chapters a day. */
export const DEFAULT_CHAPTERS_PER_DAY = 1;

/** One day's Allowance across the player's repertoires, as plain data. */
export interface Allowance {
  /** The player's default chapters a day, already parsed. */
  readonly chaptersPerDay: number;
  /** The repertoires' own chapters a day, by repertoire id. */
  readonly ownChaptersPerDay: ReadonlyMap<string, number>;
  /** Chapters started today, by repertoire. */
  readonly startedToday: ReadonlyMap<string, number>;
}

type Counts = Iterable<readonly [string, number]>;

/** An Allowance from its parts; a repertoire left out has no own number, or started none. */
export const allowanceOf = (parts: {
  readonly chaptersPerDay: number;
  readonly own?: Counts;
  readonly started?: Counts;
}): Allowance => ({
  chaptersPerDay: parts.chaptersPerDay,
  ownChaptersPerDay: new Map(parts.own),
  startedToday: new Map(parts.started),
});

/** `repertoireId`'s chapters a day: its own number, else the default. */
export const dailyLimit = (allowance: Allowance, repertoireId: string): number =>
  allowance.ownChaptersPerDay.get(repertoireId) ?? allowance.chaptersPerDay;

/** The chapters `repertoireId` started today. */
export const startedTodayIn = (allowance: Allowance, repertoireId: string): number =>
  allowance.startedToday.get(repertoireId) ?? 0;

/** Chapters still allowed to start today in `repertoireId`, never below zero. */
export const allowanceLeft = (allowance: Allowance, repertoireId: string): number =>
  Math.max(0, dailyLimit(allowance, repertoireId) - startedTodayIn(allowance, repertoireId));

/** `allowance` with one more chapter started today in `repertoireId`. */
export function withStarted(allowance: Allowance, repertoireId: string): Allowance {
  const startedToday = new Map(allowance.startedToday);
  startedToday.set(repertoireId, startedTodayIn(allowance, repertoireId) + 1);
  return { ...allowance, startedToday };
}
```

`NEW_PER_DAY` and `DEFAULT_NEW_PER_DAY` are still imported by `packages/db/src/schema/accounts.ts`, `training-schema.ts` and `packages/domain/src/training.ts` until Task 6. Keep them exported from `allowance.ts` for now with a one-line doc `/** The pre-R-269 new-moves-a-day range: only the settings columns Task 6 drops still read it. */`, then Task 6 deletes them.

- [ ] **Step 3: `learn-plan.ts` tests.** Replace the multi-repertoire/focus tests in `learn-plan.test.ts` with:
  - `learnPlan(repertoire, tracked, chapterId)` returns lines whose `chapterId` is that chapter only and whose `new` steps are exactly `untrackedIn(graph, chapterId, tracked)` (as a set).
  - A key already tracked is `known`, never `new`; a key on two paths is `new` once.
  - A paused repertoire (`active: false`) plans nothing.
  - Property: for random tracked subsets of the chapter's keys, `newKeys(plan)` equals `untrackedIn(...)` as sets (fast-check `fc.subarray(keys)`).

- [ ] **Step 4: Implement `learn-plan.ts`.** Keep `LearnStepKind`, `LearnPlanStep`, `LearnLine`, `stepOf`/`planPath` logic minus the limit. New public API:

```ts
/** One chapter to learn instead of the next one in order (R-272). */
export interface LearnFocus {
  readonly repertoireId: string;
  readonly chapterId: string;
}

/**
 * The lines that teach every untracked new move of `chapterId` (R-269: no
 * daily cut), as paths of its walk tree from the chapter root. Keys in
 * `tracked` are never planned; a key two paths hold is planned once, on
 * the first. A paused repertoire plans nothing.
 */
export function learnPlan(
  repertoire: TrainingRepertoire,
  tracked: ReadonlySet<string>,
  chapterId: string,
): LearnLine[] {
  const chapter = repertoire.graph.chapters.find((c) => c.id === chapterId);
  if (!repertoire.active || chapter === undefined) return [];
  const planned = new Set(tracked);
  const plan: LearnLine[] = [];
  for (const path of chapterWalks(repertoire.graph)(chapterId).paths()) {
    const steps = planPath(repertoire, path, planned);
    if (steps.length > 0)
      plan.push({ repertoireId: repertoire.id, chapterId, rootKey: chapter.rootKey, steps });
  }
  return plan;
}
```

with `stepOf(repertoire, move, planned)` returning `known` when `planned.has(key)`, else adding the key and returning `new`. Delete `Planner`, `leftIn`, `Candidate`, `candidateLines`, `chaptersIn`, `pathsOf`, `planned` (function).

- [ ] **Step 5: `learn-outlook.ts` tests.** Rewrite `learn-outlook.test.ts` around the new day (`LearnDay` now has `openChapters`). Cases:
  1. No open chapter, a start left: `learnStart(day)` is `drill`, `learnLines` teach chapter 1 only, `toLearnCount` = chapter 1's untracked count (no cut, even above 10).
  2. Chapter 1 open: a day whose focus names chapter 2 gives `learnStart` = `{ kind: 'chapterInProgress', chapterId: <chapter 1> }`, no lines.
  3. No starts left and nothing open: `limitReached`; with chapter 1 open and no starts left: `drill` on chapter 1.
  4. Every move tracked: `nothingLeft`.
  5. `nextLearnRepertoire` skips a repertoire with no starts left and nothing open, picks the next in learn order (R-145, R-273).
  6. `chapterLearnStates(day, repertoireId)` returns, per chapter id, the `canLearn` answer (the open chapter `continue`, the others `inProgress` refusals naming it).
  7. `learnChapterOf(day, id)` = `chapterToLearn` for an unfocused day, the focus chapter for a focused one.
  8. Transposition: a day whose `tracked` holds moves of chapter 2 learned through chapter 1, with no open row, still lets chapter 2 start (`start`, not `continue`).

- [ ] **Step 6: Implement `learn-outlook.ts`.** Replace `cutLine`/`withinLimit`. The shapes:

```ts
export interface LearnDay {
  /** The repertoires in scope, in learn order (R-145), paused ones included. */
  readonly repertoires: readonly TrainingRepertoire[];
  /** Tracked keys: a Review exists (R-181). */
  readonly tracked: ReadonlySet<string>;
  /** Chapters a day and chapters started today (R-269). */
  readonly allowance: Allowance;
  /** The open chapter by repertoire id (R-270), as stored. */
  readonly openChapters: ReadonlyMap<string, string>;
  /** One chapter to learn instead of the next in order. */
  readonly focus?: LearnFocus;
}

export type LearnStart =
  | { readonly kind: 'drill' }
  | { readonly kind: 'limitReached' }
  | { readonly kind: 'chapterInProgress'; readonly chapterId: string }
  | { readonly kind: 'nothingLeft' };

interface RepertoireOutlook {
  readonly repertoireId: string;
  /** Some chapter has untracked moves, whatever the Allowance. */
  readonly movesLeft: boolean;
  /** The chapter a session of it teaches (focus, else chapterToLearn); null when none. */
  readonly chapterId: string | null;
  /** canLearn on that chapter; null without one. */
  readonly decision: ChapterLearnState | null;
  /** The lines it would teach now: the chapter's, when decision is ok. */
  readonly lines: readonly LearnLine[];
}
```

```ts
const factsOf = (day: LearnDay, repertoire: TrainingRepertoire, chapterId: string) => ({
  graph: repertoire.graph,
  repertoireId: repertoire.id,
  chapterId,
  tracked: day.tracked,
  open: day.openChapters,
  startsLeft: allowanceLeft(day.allowance, repertoire.id),
});

function repertoireOutlook(day: LearnDay, repertoire: TrainingRepertoire): RepertoireOutlook {
  const focus = day.focus?.repertoireId === repertoire.id ? day.focus : undefined;
  const chapterId =
    focus?.chapterId ??
    chapterToLearn(repertoire.graph, repertoire.id, day.openChapters, day.tracked);
  const decision =
    chapterId === null || !repertoire.active ? null : canLearn(factsOf(day, repertoire, chapterId));
  return {
    repertoireId: repertoire.id,
    movesLeft:
      repertoire.active &&
      repertoire.graph.chapters.some((c) => untrackedIn(repertoire.graph, c.id, day.tracked).length > 0),
    chapterId,
    decision,
    lines: decision?.ok === true && chapterId !== null ? learnPlan(repertoire, day.tracked, chapterId) : [],
  };
}

function startOf(own: RepertoireOutlook): LearnStart {
  const { decision } = own;
  if (!own.movesLeft || decision === null) return NOTHING_LEFT;
  if (decision.ok) return { kind: 'drill' };
  switch (decision.refusal.reason) {
    case CHAPTER_REFUSALS.inProgress:
      return { kind: 'chapterInProgress', chapterId: decision.refusal.chapterId };
    case CHAPTER_REFUSALS.noneLeftToday:
      return { kind: 'limitReached' };
    case CHAPTER_REFUSALS.nothingNew:
      return NOTHING_LEFT;
  }
}
```

`outlookOf(day)`: session = the focus's repertoire outlook when focused, else the first with `lines.length > 0`; `start` = the session's `startOf` when there is a session; unfocused with no session: `limitReached` if any repertoire's `startOf` is `limitReached`, else `nothingLeft`. Keep the `WeakMap` memo and the exported reads `learnOutlook`, `nextLearnRepertoire`, `learnLines`, `toLearnCount`, `learnStart`, `repertoireLearn` (now `startOf(own)`), `repertoireToLearn`, `newKeys`. Add:

```ts
/** The chapter a learn session of `repertoireId` alone teaches; null when none (R-273). */
export const learnChapterOf = (day: LearnDay, repertoireId: string): string | null =>
  ownOutlook(day, repertoireId)?.chapterId ?? null;

/**
 * Each chapter of `repertoireId` with whether it may be learned now
 * (R-270, R-275): what the repertoire page shows on its rows and its Learn
 * chapter button. Empty for a paused repertoire or one the day does not hold.
 */
export function chapterLearnStates(
  day: LearnDay,
  repertoireId: string,
): Record<string, ChapterLearnState> {
  const repertoire = day.repertoires.find((r) => r.id === repertoireId);
  if (repertoire === undefined || !repertoire.active) return {};
  return Object.fromEntries(
    repertoire.graph.chapters.map((c) => [c.id, canLearn(factsOf(day, repertoire, c.id))]),
  );
}
```

Split any function that the CRAP/complexity gate flags (max cyclomatic 10).

- [ ] **Step 7: `training-day.ts`.** `LearnedMove` gains `readonly chapterId: string | undefined;`. `withLearned` mirrors `noteChapterLearned`: for each fresh move learned at or after `dayStart` with a `chapterId`, when `inProgress(graph, repertoireId, open, tracked)` is null, set `open` to that chapter and `withStarted` the allowance; the day returned carries the new `openChapters`. Tests in `training-day.test.ts`: learning the first move of chapter 1 opens it and uses one start; learning a second move of it uses none; a move with `chapterId: undefined` opens nothing.

- [ ] **Step 8: `today-rows.ts`.** `TodayAction` learn becomes `{ kind: 'learn'; chapterId: string }`; `todayAction(due, learnChapter: string | null)`. `rowOf` uses `learnChapterOf(day, id)` when `repertoireLearn(day, id).kind === 'drill'`, else null. `TodayRow.toLearn` stays the moves count (`repertoireToLearn`). Update `today-rows.test.ts` and the hero (`apps/web/src/app/today/hero-state.ts`: pass `learnChapter: string | null` instead of `toLearn`).

- [ ] **Step 9: Callers.**
  - `packages/db/src/training/snapshot.ts`: `TrainingSnapshot` replaces `learnedToday` with `startedToday: ReadonlyMap<string, number>` (from `chaptersStartedBetween(tx, playerId, dayStart(now), dayEnd(now))`) and adds `openChapters` (from `openChapters(tx, playerId)`). Keep `newPerDayOf` in the snapshot until Task 6, but do not feed the old new-moves numbers into the chapter Allowance: until Task 6, `snapshotDay` uses `DEFAULT_CHAPTERS_PER_DAY` and no own numbers, with the comment `// Task 6 reads chapters_per_day`. This keeps the build green without misreading the old column as chapters.
  - `apps/web/src/server/training.ts` `snapshotDay`: `allowance: allowanceOf({ chaptersPerDay: DEFAULT_CHAPTERS_PER_DAY, started: snapshot.startedToday })`, `openChapters: snapshot.openChapters`.
  - `apps/web/src/lib/day-codec.ts`: `AllowanceData` → `{ chaptersPerDay; ownChaptersPerDay; startedToday }`; `LearnDayData` gains `openChapters: Counts`-like pairs `readonly (readonly [string, string])[]`; encode/decode them; `encodeRepertoireLearn` narrows `openChapters` to the repertoire.
  - `apps/web/src/lib/routes.ts`: `learnPath(repertoireId, { chapterId })`; drop `LINE_PARAM` from `trainingQuerySchema` and wherever the focus is read (`grep -rn "LINE_PARAM\|lineIndex" apps/web/src`).
  - The learn drill: wherever it builds the learned `TrainingResult` and the `LearnedMove`, add `chapterId: line.chapterId`.
  - `summary-line.tsx` `LimitReached`: reads `dailyLimit(decodeAllowance(...))` unchanged in shape; message keys change in Task 8.
  - `learn-link.tsx`: drop `lineIndex`; keep compiling until Task 8 deletes it.

- [ ] **Step 10: Run**

Run: `pnpm test:unit`, then `pnpm typecheck`, then `pnpm test:db`, then `pnpm test:component` (one at a time).
Expected: PASS. Fix every caller the typecheck names; do not widen types.

- [ ] **Step 11: Commit**

```bash
git add packages apps/web/src
git commit -m "feat(chess): the training day learns one chapter, a whole chapter at a time (#425)"
```

---

### Task 5: Remove "I know this" (owner: chess-dev for chess, backend-dev for domain/db, web-dev for web; one commit)

**Files:**
- Delete: `packages/domain/src/know-scope.ts`, `packages/domain/src/know-scope.test.ts`, `packages/db/src/training/know.ts` and its test (`grep -rln "know" packages/db/test`), `apps/web/src/app/repertoire-view/know-this.tsx`, `know-this.test.tsx`, `know-choice.tsx`, `know-choice.test.tsx`, `apps/web/src/app/repertoires/know-actions.ts` (+ test if any), `apps/web/e2e/training-know.spec.ts`.
- Modify: `packages/chess/src/training/learn.ts` (remove `knowThis`), `answers.ts` (remove `learnAgainKeys`), `training.ts`, `index.ts`, `packages/domain/src/index.ts`, `packages/db/src/index.ts`, `apps/web/src/app/repertoire-view/{train-here,repertoire-shell}.tsx`, `apps/web/src/i18n/messages/en.json` (`training.know.*` except `section`, which Task 8 removes with Train here), `apps/web/e2e/support/training-cast.ts`, `apps/web/e2e/training-learn.spec.ts` if it uses know.

- [ ] **Step 1: Find every use**

Run: `grep -rn "knowThis\|learnAgainKeys\|KnowThis\|KnowChoice\|know-actions\|canMarkKnown\|knowScopeSchema\|KnowScope\|training\.know\." packages apps/web/src apps/web/e2e --include=*.ts --include=*.tsx`
Expected: the files listed above only.

- [ ] **Step 2: Delete and unwire.** Remove the files; remove their exports; in `repertoire-shell.tsx` delete `barActionOf` and pass no `barAction` (Task 8 adds the Learn variation button); in `train-here.tsx` drop `KnowThisInline`/`useKnowChoices` and the line link (it keeps only `LearnLink` for the chapter until Task 8). Keep `knownWithoutLearning` everywhere (R-274: old skipped Reviews still read as skipped). Keep `reviews.skipped_at` and the `reviews_entered_once` check.

- [ ] **Step 3: Remove the catalogue keys** under `training.know` (all but `section`). Run the catalogue check the web tests use (`pnpm test:component` covers unused/missing keys if the repo has such a test; `grep -rn "training.know" apps/web/src` must print only `section`).

- [ ] **Step 4: Run**

Run: `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:db && pnpm test:component` (one suite at a time), then `node quality/gate.mjs check --only knip`.
Expected: PASS; knip reports nothing new from this task.

- [ ] **Step 5: Commit**

```bash
git add -A packages apps/web
git commit -m "feat: drop I know this and Learn again (R-274, #425)"
```

---

### Task 6: Chapters a day in settings (owner: backend-dev for domain/db, web-dev for the form)

**Files:**
- Modify: `packages/db/src/schema/accounts.ts`, `packages/db/src/training-schema.ts`
- Generated: `packages/db/migrations/0025_chapters_per_day.sql`
- Modify: `packages/db/src/training/settings.ts`, `snapshot.ts`, `packages/domain/src/training.ts` (+ tests), `packages/chess/src/training/allowance.ts` (delete `NEW_PER_DAY`, `DEFAULT_NEW_PER_DAY`), `apps/web/src/server/training.ts`, `apps/web/src/app/settings/{training-form.tsx,actions.ts}` (+ tests), `apps/web/src/i18n/messages/en.json`, persona seeds that set `newPerDay` (`grep -rn "newPerDay" packages/db/local`).

- [ ] **Step 1: Domain tests first.** In `packages/domain/src/training.test.ts`, change the settings tests: field `chaptersPerDay` 0-5 (accept `'0'`, `'5'`; refuse `'6'`, `'-1'`, `'1.5'`, `''` with `TRAINING_ISSUES.chaptersPerDay`); per repertoire `ownChaptersPerDay` empty means null, `'6'` refused with `TRAINING_ISSUES.repertoireChaptersPerDay` naming the repertoire. Run, expect FAIL.

- [ ] **Step 2: Domain.** Rename in `packages/domain/src/training.ts`: `TRAINING_ISSUES.newPerDay` → `chaptersPerDay: 'training.settings.chaptersPerDay'`, `repertoireNewPerDay` → `repertoireChaptersPerDay: 'training.settings.repertoireChaptersPerDay'`; schema field `chaptersPerDay: wholeNumber(CHAPTERS_PER_DAY.min, CHAPTERS_PER_DAY.max, TRAINING_ISSUES.chaptersPerDay)`; default from `DEFAULT_CHAPTERS_PER_DAY`; `TrainingSettingsInput.newPerDay` → `chaptersPerDay`, `ownNewPerDay` → `ownChaptersPerDay`; `repertoireNewPerDaySchema` → `repertoireChaptersPerDaySchema`. Run domain tests, expect PASS.

- [ ] **Step 3: Schema.** `accounts`: replace `newPerDay` with

```ts
    /** R-269: chapters a day (0-5). */
    chaptersPerDay: integer('chapters_per_day').notNull().default(DEFAULT_CHAPTERS_PER_DAY),
```

and the check `accounts_chapters_per_day_check` `between(t.chaptersPerDay, CHAPTERS_PER_DAY.min, CHAPTERS_PER_DAY.max)`. Update the doc comment (R-62, R-205, R-269). `repertoireTrainingSettings`: `chaptersPerDay: integer('chapters_per_day').notNull()` with check `repertoire_training_settings_chapters_per_day_check`. (Every existing row is deleted by the migration, R-269: values are reset.)

- [ ] **Step 4: Generate (two migrations, in this order)**

Adding a NOT NULL column without a default to `repertoire_training_settings` fails on existing rows, and R-269 resets those values anyway. So:

1. **Before** the Step 3 schema edit is saved (stash nothing; do Step 4.1 first, then Step 3), run `pnpm --filter @mychess/db exec drizzle-kit generate --custom --name reset_repertoire_new_per_day` and write into the generated empty file: `DELETE FROM "repertoire_training_settings";` (a custom migration is written by hand by design; it has not reached `main`).
2. After the Step 3 edit, run `pnpm --filter @mychess/db exec drizzle-kit generate --name chapters_per_day`. If drizzle-kit asks "rename or create?", answer **create**. Expected SQL: drop `new_per_day` and its checks on both tables, add `chapters_per_day` (accounts with `DEFAULT 1`), add the new checks.

Read both files. Run `pnpm --filter @mychess/db exec vitest run test/schema.test.ts` (the migration round trip).

- [ ] **Step 5: Repository.** `packages/db/src/training/settings.ts`: rename the columns read and written (`chaptersPerDay`), the function `ownNewPerDay` → `ownChaptersPerDay`, `writeNumber` writes `chaptersPerDay`. `snapshot.ts`: `newPerDayOf` → `chaptersPerDayOf` from `ownChaptersPerDay`; `server/training.ts` `snapshotDay`: `allowanceOf({ chaptersPerDay: snapshot.settings.chaptersPerDay, own: snapshot.chaptersPerDayOf, started: snapshot.startedToday })` (replaces Task 4's default-only stopgap). Seeds: replace `newPerDay` with `chaptersPerDay` values in 0-5.

- [ ] **Step 6: DB tests.** Update the settings tests in `packages/db/test/` (`grep -rln "newPerDay" packages/db/test`): the default is 1; 5 is stored; 6 violates the check. Run `pnpm test:db`, expect PASS.

- [ ] **Step 7: Settings form.** `apps/web/src/app/settings/training-form.tsx` and `actions.ts`: the field name `chaptersPerDay`, per-repertoire fields `chaptersPerDay.<id>`, `min=0 max=5`. Messages in `en.json`:

```json
"chaptersPerDayLabel": "Chapters a day (default)",
"chaptersPerDayHint": "From 0 to 5; 0 means review only.",
"chaptersPerDay": "Chapters a day must be a whole number from 0 to 5.",
"repertoireChaptersPerDay": "A repertoire's chapters a day must be empty or a whole number from 0 to 5."
```

Remove the four `newPerDay*` keys. Update the form's component test to assert the label "Chapters a day (default)" and that `6` shows the refusal text.

- [ ] **Step 8: Delete `NEW_PER_DAY`/`DEFAULT_NEW_PER_DAY`** from `allowance.ts` and the chess exports; `grep -rn "NEW_PER_DAY\|newPerDay" packages apps/web/src` prints nothing.

- [ ] **Step 9: Run** `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:db && pnpm test:component`. Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add -A packages apps/web/src
git commit -m "feat: chapters a day replaces new moves a day (R-269, #425)"
```

---

### Task 7: The repertoire page opens on the chapter list (owner: web-dev)

**Files:**
- Modify: `apps/web/src/app/repertoire-view/screen-state.ts` (+ `screen-state.test.ts`)
- Modify: `apps/web/src/app/repertoire-view/repertoire-panel.tsx`, `chapter-list.tsx` (+ test), `chapter-row.tsx`
- Create: `apps/web/src/app/repertoire-view/chapter-heading.tsx` (+ `chapter-heading.test.tsx`)
- Modify: `apps/web/src/app/repertoire-view/board-row.tsx` (steps hidden in the list view), `use-screen.ts` (the `?chapter=` param opens the chapter view)
- Modify: `apps/web/src/i18n/messages/en.json` (`repertoires.chapters.all`, `repertoires.chapters.heading`)

- [ ] **Step 1: Screen-state tests.** Add to `screen-state.test.ts`:

```ts
it('opens on the chapter list when the repertoire has chapters and none is named', () => {
  const state = initialState(graphWithTwoChapters);
  expect(state.view).toBe('list');
  expect(state.chapterId).toBe(graphWithTwoChapters.chapters[0]?.id);
});

it('opens the named chapter in the chapter view', () => {
  const id = graphWithTwoChapters.chapters[1]?.id ?? '';
  expect(initialState(graphWithTwoChapters, 'browse', id).view).toBe('chapter');
});

it('shows the chapter view for a repertoire without chapters (R-111)', () => {
  expect(initialState(emptyGraph).view).toBe('chapter');
});

it('choosing a chapter opens it at its root; All chapters returns to the list', () => {
  const opened = reduce(initialState(graphWithTwoChapters), { type: 'chapter', chapterId: 'c2' });
  expect(opened).toMatchObject({ view: 'chapter', chapterId: 'c2', path: [] });
  expect(reduce(opened, { type: 'chapters' }).view).toBe('list');
});
```

(Use the file's existing fixtures and `initialState` signature; read its lines 117-135 for the parameter order.)

- [ ] **Step 2: Implement.** `ScreenState` gains `readonly view: 'list' | 'chapter';`. `initialState`: `view: opened !== undefined && chapterId === null && graph.chapters.length > 0 ? 'list' : 'chapter'`. `NavigationAction` gains `{ readonly type: 'chapters' }`. Reducer: `'chapter'` sets `view: 'chapter'`; `'chapters'` sets `view: 'list', path: []`; `'saved'` with a new `chapterId` (a chapter the builder just created) sets `view: 'chapter'`. Run the test, expect PASS.

- [ ] **Step 3: `ChapterHeading` test and component.**

```tsx
// chapter-heading.tsx
'use client';

import type { Chapter, Standing } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { chapterLabel, type ChapterNames } from '../../lib/chapter-label';
import { StandingLine } from '../standing-line';
import { TEXT_LINK } from '../settings/styles';

/**
 * The open chapter's head (R-275): "All chapters" back to the list, then
 * "Ch 2/6 · <title>" wrapped in full, then its standing for a player who
 * trains it.
 */
export function ChapterHeading({
  chapters,
  chapter,
  names,
  standing,
  onAll,
}: {
  readonly chapters: readonly Chapter[];
  readonly chapter: Chapter;
  readonly names: ChapterNames;
  readonly standing: Standing | undefined;
  readonly onAll: () => void;
}): JSX.Element {
  const t = useTranslations();
  const index = chapters.findIndex((c) => c.id === chapter.id);
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={onAll} className={`${TEXT_LINK} self-start`}>
        {t('repertoires.chapters.all')}
      </button>
      <h2 className="font-semibold">
        {t('repertoires.chapters.line', {
          index: index + 1,
          count: chapters.length,
          title: chapterLabel(t, names, chapters)(chapter),
        })}
      </h2>
      {standing === undefined ? null : (
        <StandingLine standing={standing} due={standing.counts.due} />
      )}
    </div>
  );
}
```

Test (`chapter-heading.test.tsx`, render with the repo's intl test wrapper used by `chapter-list.test.tsx`): shows "All chapters", the "Ch 2/2 · …" heading, the standing line when given; clicking "All chapters" calls `onAll` once. Message: `"all": "All chapters"` under `repertoires.chapters`. Check the page has one `h1` (top bar) and the new `h2` does not clash with existing heading levels in the panel (`grep -n "<h2" apps/web/src/app/repertoire-view`).

- [ ] **Step 4: Panel.** `RepertoirePanel`: in `view === 'list'` render the summary, changes, then `ChapterList` as an always-open list (no disclosure) and nothing else; in `view === 'chapter'` render the summary, changes, `ChapterHeading` (when `chapter` exists) then `ChapterBody`, or `content.empty` without chapters. `ChapterList` loses `useDisclosure`/`Chevron` and the closed line (R-275 replaces R-116's closed list); its rows call `onSelect`. Builder mode: the list keeps rename/delete per row and "Add chapter"; adding a chapter dispatches as today and the `saved` action opens it.

- [ ] **Step 5: Board row.** In `board-row.tsx`, `Steps` renders only in `view === 'chapter'` (the list view has no line to step through). The board in the list view shows the current chapter's root position, read-only: pass `onMove={undefined}` from `repertoire-shell.tsx` when `view === 'list'` and the mode is browse; in build mode in the list view the board is also read-only (a move needs an open chapter, except with no chapters, where `view` is `chapter`).

- [ ] **Step 6: Update component tests** that assumed the move list on load (`repertoire-shell.test.tsx`, `move-list.test.tsx` callers, `repertoire-frame.test.tsx`, `chapter-list.test.tsx`): open a chapter first (click its row) before asserting moves. Run `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/repertoire-view`. Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): the repertoire page opens on its chapter list (R-275, #425)"
```

---

### Task 8: Learn variation in the bar; Review only in the summary (owner: web-dev)

**Files:**
- Create: `apps/web/src/app/repertoire-view/learn-chapter-button.tsx` (+ test)
- Modify: `apps/web/src/server/training.ts` (`TrainNow` carries chapter states)
- Modify: `apps/web/src/app/repertoire-view/{repertoire-shell,repertoire-panel,board-row,summary-line,chapter-row,chapter-list,test-training}.tsx|ts` (+ tests)
- Delete: `train-here.tsx`, `train-here.test.tsx`, `learn-link.tsx`, `learn-link.test.tsx`, `bar-position.tsx`, `bar-position.test.tsx`
- Modify: `apps/web/src/i18n/messages/en.json`

- [ ] **Step 1: Server data.** In `apps/web/src/server/training.ts`, `TrainNow` loses `learn` and `limitReached` and gains

```ts
  /** Each chapter's Learn variation state (R-270, R-275), by chapter id. */
  readonly chapters: Readonly<Record<string, ChapterLearnState>>;
  /** The repertoire's chapters a day (R-269), for the limit line. */
  readonly chaptersPerDay: number;
```

filled in `trainNow` with `chapterLearnStates(day, id)` and `dailyLimit(day.allowance, id)`. `ChapterLearnState` is plain data (a `Result` object), so it crosses to the client as is. Update `test-training.ts`'s fixture. If `encodeRepertoireLearn` is now unused, delete it (knip).

- [ ] **Step 2: `LearnChapterButton` test.**

```tsx
// learn-chapter-button.test.tsx (cases)
// 1. state ok start, count 10 -> a link named "Learn variation (10)" to learnPath(r, { chapterId })
// 2. state ok continue, count 3 -> "Learn variation (3)"
// 3. refusal inProgress naming chapter c1 titled "Italian" -> a disabled button "Learn variation"
//    described by "Finish Italian first"
// 4. refusal noneLeftToday -> disabled, described by "No chapters left today"
// 5. refusal nothingNew -> renders nothing
```

Write these with `render` + the intl wrapper, as `learn-link.test.tsx` did (copy its setup before deleting it).

- [ ] **Step 3: Implement**

```tsx
'use client';

import type { ChapterLearnState } from '@mychess/chess';
import { CHAPTER_REFUSALS } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useId, type JSX } from 'react';
import { learnPath } from '../../lib/routes';
import { COMPACT_PRIMARY, COMPACT_DISABLED } from '../buttons';

/**
 * Learn variation (N) (R-272, R-275): a link that starts or continues the
 * open chapter's learning; disabled, with its reason, while another
 * chapter is in progress or the day's chapters are used; nothing when the
 * chapter has nothing new.
 */
export function LearnChapterButton({
  repertoireId,
  chapterId,
  state,
  titleOf,
}: {
  readonly repertoireId: string;
  readonly chapterId: string;
  readonly state: ChapterLearnState;
  /** A chapter's title, for "Finish <title> first". */
  readonly titleOf: (chapterId: string) => string;
}): JSX.Element | null {
  const t = useTranslations('training.chapter');
  const reasonId = useId();
  if (state.ok)
    return (
      <Link href={learnPath(repertoireId, { chapterId })} className={COMPACT_PRIMARY}>
        {t('learn', { count: state.value.count })}
      </Link>
    );
  const { refusal } = state;
  if (refusal.reason === CHAPTER_REFUSALS.nothingNew) return null;
  const reason =
    refusal.reason === CHAPTER_REFUSALS.inProgress
      ? t('finishFirst', { title: titleOf(refusal.chapterId) })
      : t('noneLeftToday');
  return (
    <span className="flex items-center gap-2">
      <button type="button" disabled aria-describedby={reasonId} className={COMPACT_DISABLED}>
        {t('learnPlain')}
      </button>
      <span id={reasonId} className="text-sm text-fg-muted">{reason}</span>
    </span>
  );
}
```

Check `apps/web/src/app/buttons.ts` for the compact disabled style name; if there is none, use `COMPACT_TONAL` with the `disabled` attribute (Tailwind `disabled:` variants in the existing button classes). Messages under `training.chapter`:

```json
"chapter": {
  "learn": "Learn variation ({count})",
  "learnPlain": "Learn variation",
  "finishFirst": "Finish {title} first",
  "noneLeftToday": "No chapters left today",
  "inProgress": "Finish the chapter in progress first",
  "nothingNew": "Every move of this chapter is learned"
}
```

(`inProgress` and `nothingNew` back the refusal keys themselves, `training.chapter.inProgress` and `training.chapter.nothingNew`; `noneLeftToday` doubles as `training.chapter.noneLeftToday`.)

- [ ] **Step 4: Bar and phone placement.** `repertoire-shell.tsx`: `barAction` = `LearnChapterButton` when `panel.training?.trainable` is not null, the mode is browse, `view === 'chapter'` and a chapter is open. `board-row.tsx`: remove `BarPosition` and its `openings` prop (and `names.openings` passing if now unused; keep `ChapterNames.openings` if other code reads it, else knip will say). Below `lg`, `RepertoirePanel`'s `UnderMoves` renders the same `LearnChapterButton` under the move list with `lg:hidden`; the bar copy is `hidden lg:flex` (check `repertoire-frame.tsx` `BAR_ACTION` already hides below lg; if so, render once in the bar and once in the panel with `lg:hidden`).

- [ ] **Step 5: Summary.** `summary-line.tsx` `TrainLinks`: only Review N (filled, `COMPACT_PRIMARY`) when `counts.due > 0`; remove the Learn today link and `LimitReached`/`LimitLine`. `hasTrainLinks` = `counts.due > 0`. Remove `repertoires.summary.learnToday`, `limitDone`, `limitChange`, `training.repertoire.learnThisLine`, `learnThisChapter`, `limitReached`, `limitSettings`, `training.know.section` from `en.json` (check each with grep first; `training.repertoire.limitReached` may also serve the training screen: keep it if `grep` finds another user).

- [ ] **Step 6: Locked rows.** `chapter-row.tsx`: a new optional prop `learn?: ChapterLearnState`; under the standing, when `learn` is a refusal of `inProgress` or `noneLeftToday`, a muted line with the same words as the button's reason; a row whose state is `ok` with `kind: 'continue'` adds "In progress" (`training.chapter.current`: `"In progress"`) after the standing. `ChapterList` passes `standings` and `learnStates` from `content.training?.trainable?.chapters` while browsing.

- [ ] **Step 7: Delete** `train-here.tsx`, `learn-link.tsx`, `bar-position.tsx` and their tests. Run `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/repertoire-view`, `pnpm typecheck`, `pnpm lint`, `node quality/gate.mjs check --only knip`. Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add -A apps/web/src
git commit -m "feat(web): Learn variation in the bar, Review only in the summary (R-272, R-275, #425)"
```

---

### Task 9: Today, the cards and the training screen (owner: web-dev)

**Files:**
- Modify: `apps/web/src/app/today/{hero-state.ts,today-hero.tsx}` (+ tests), Today's row component (find with `grep -rn "training.today.learn" apps/web/src`), `apps/web/src/app/repertoire-card/repertoire-card.tsx` (+ test), `apps/web/src/server/training.ts` (`learnRepertoireId` stays; add `learnChapterId`), `apps/web/src/app/training/empty-panel.tsx` (+ test), the training header (find with `grep -rn "training.title.learn" apps/web/src`), `apps/web/src/i18n/messages/en.json`.

- [ ] **Step 1: Tests first.** Update:
  - `hero-state.test.ts`: `heroState({ due: 0, learnChapter: 'c1', cards: 2 })` is `'learn'`; `learnChapter: null` is `'done'`.
  - The hero/rows/card tests: the Learn label reads "Learn 1 chapter" and links to `learnPath(r, { chapterId })` (the hero) or `trainingPath('learn', r)` (rows and cards: the server picks the chapter, R-273).
  - `empty-panel.test.tsx`: `{ kind: 'chapterInProgress', chapterId: 'c1' }` shows "Finish <title> first" and a link back to the repertoire page opened on that chapter (`repertoirePath(r) + '?chapter=c1'`, read `routes.ts` for the helper); `limitReached` shows "Today's chapters are done" / "You can start a new chapter tomorrow."
  Run them, expect FAIL.

- [ ] **Step 2: Implement.** Messages:

```json
"training.today.learn": "Learn 1 chapter",
"repertoireCard.learnNew": "Learn 1 chapter",
"training.empty.limitReached.title": "Today's chapters are done",
"training.empty.limitReached.body": "You can start a new chapter tomorrow.",
"training.empty.chapterInProgress.title": "Finish {title} first",
"training.empty.chapterInProgress.body": "One chapter of a repertoire is learned at a time.",
"training.empty.chapterInProgress.open": "Open the chapter"
```

(Rename `repertoireCard.learnNew` to `repertoireCard.learnChapter` if the key name would mislead; update its callers.) `training.empty.nothingDue.learn` and `training.done.learn` keep naming moves only if they still show a move count; change both to "Learn 1 chapter" if they start a learn session. The training header (R-224) names the chapter for a learn session: pass `chapterTitles[learnLines[0].chapterId]` (the entries already carry `chapterTitles`).

- [ ] **Step 3: Run** `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/today src/app/repertoire-card src/app/training`, then `pnpm typecheck && pnpm lint`. Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src
git commit -m "feat(web): Learn 1 chapter on Today and the cards; the learn screen names its chapter (R-273, #425)"
```

---

### Task 10: E2E (owner: qa)

**Files:**
- Modify: `apps/web/e2e/training-learn.spec.ts`, `repertoire-clarity.spec.ts`, `today.spec.ts`, `repertoire-cards.spec.ts`, `settings.spec.ts`, `training-per-repertoire.spec.ts`, `repertoire-screen.spec.ts`, `apps/web/e2e/support/training-cast.ts`
- Already deleted in Task 5: `training-know.spec.ts`

- [ ] **Step 1: Find every assumption that breaks**

Run: `grep -rn "learnToday\|learnThisLine\|learnThisChapter\|know\.\|newPerDay\|limitReached\|learnNew\|BarPosition\|bar" apps/web/e2e`
Expected: the specs above.

- [ ] **Step 2: Write the journeys** (each its own `test`, desktop; tag `@mobile` where the phone layout matters):
  1. A player opens a repertoire: the chapter list shows, no move list (`getByRole('list')` of moves absent); clicking a chapter shows "All chapters", its heading and its moves; "All chapters" returns.
  2. Learn variation (N) in the bar starts a learn session of that chapter; finishing one line and leaving; the page shows the chapter "In progress" and another chapter's row says "Finish <title> first" and its Learn variation is disabled.
  3. With 1 chapter a day (the default), after starting chapter 1 and completing it, chapter 2's Learn variation is disabled with "No chapters left today" (use a short two-chapter persona repertoire or a fixture PGN).
  4. Today: the hero and the row say "Learn 1 chapter" and start the session on the repertoire's next chapter.
  5. Settings: "Chapters a day (default)" saves 2; refused 6 shows the message.
  6. `@mobile`: on Pixel 7 the chapter list shows first; opening a chapter shows Learn variation under the move list.
  Clean up any `e2e-*@mychess.test` accounts the specs create, as the existing support helpers do.

- [ ] **Step 3: Run** `cd apps/web && pnpm exec playwright test training-learn repertoire-clarity today repertoire-cards settings training-per-repertoire repertoire-screen` against the local stack (see `docs/quality-gates.md` / `apps/web/e2e/README` for the local E2E command). Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add -A apps/web/e2e
git commit -m "test(e2e): chapter learning journeys (#425)"
```

---

### Task 11: Design doc and sign-off (owner: ux-designer)

**Files:**
- Modify: `docs/design/repertoire-screen.md`

- [ ] **Step 1:** Rewrite the sections that describe the chapter line (closed disclosure), the desktop bar (R-253, R-263) and Train here (R-206, R-227, R-264): the list view, the chapter view with "All chapters", the bar with steps and Learn variation only, the summary with Review only, locked rows. Replace the ASCII mock-ups at lines ~374 and ~477 with the list and chapter states.
- [ ] **Step 2:** Screenshots at 393px and 1280px, light and dark, of the list view and the chapter view (with a locked row), using the persona stack; attach them to #425.
- [ ] **Step 3: Commit**

```bash
git add docs/design/repertoire-screen.md
git commit -m "docs(design): repertoire page list and chapter views (#425)"
```

---

### Task 12: Close-out (owner: lead)

- [ ] **Step 1:** `node quality/gate.mjs check` (Docker running). Grep its log for `PASSED`.
- [ ] **Step 2:** Run `mp-code-review` on the diff since `05f1f16c`, `improve-codebase-architecture` on the new and touched files, fix what they raise, `retro`.
- [ ] **Step 3:** Push to `main`, watch CI (gate, E2E, deploy), then close #425 with a summary.

---

## Self-review

- **Spec coverage.** R-269 chapters a day: Tasks 4 and 6. R-270 one at a time: Tasks 2, 3, 4, 8. R-271 coach edits: Task 2 (`inProgress` reads a fully tracked open chapter as complete; a completed row is never reopened because only open rows are read) and Task 3 (case 5). R-272 chapter scope only: Tasks 4 (line focus removed) and 8 (Learn today and line link removed). R-273 Today/cards/header: Tasks 4 (`learnChapterOf`, `todayAction`) and 9. R-274 no I know this: Task 5, legacy skipped kept. R-275 page: Tasks 7 and 8. Docs: Tasks 1 and 11. Testing section: each task's tests plus Task 10.
- **Deviation from the spec, recorded above:** the chapter row is written with the first learned move in `recordResults`, not by a start action (decision 1).
- **Type consistency.** `ChapterLearnState`, `CHAPTER_REFUSALS`, `canLearn`, `inProgress`, `untrackedIn`, `chapterToLearn` (Task 2) are the names Tasks 3, 4, 8 use. `Allowance { chaptersPerDay, ownChaptersPerDay, startedToday }`, `allowanceOf({ chaptersPerDay, own, started })`, `withStarted` (Task 4) are what Tasks 4 and 6 call. `LearnDay.openChapters` (Task 4) is what `withLearned`, the codec and the snapshot fill. `LearnFocus { repertoireId, chapterId }` and `learnPath(r, { chapterId })` match across Tasks 4, 8, 9.
