# Per-repertoire daily new moves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each repertoire a player trains gets its own daily new-move allowance (its own number from Settings, else the player's default), moves count against the repertoire that taught them, and Today's hero learns the next repertoire only (R-238, R-239; issue #405).

**Architecture:** The rule lives in `packages/chess` (`training-day.ts`, `learn-plan.ts`, `queue.ts`): `TrainingDay.learnedToday` becomes a map by repertoire and the day gains `newPerDayOf`; one function, `allowanceIn(day, repertoireId)`, decides what is left, and `nextLearnRepertoire(day)` narrows an unscoped learn session. `packages/db` stores which repertoire taught a move (`reviews.learned_from_repertoire_id`) and the per-repertoire numbers (`repertoire_training_settings`) and reads both into the snapshot. `apps/web` carries the maps through, links the hero to the next repertoire, and adds the per-repertoire rows to Settings' Training card.

**Tech Stack:** TypeScript, zod, Drizzle (Postgres), Next.js App Router, next-intl, vitest, Testcontainers, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-per-repertoire-new-moves-design.md`. Rulings R-238, R-239.

**Agents:** Task 1 chess-dev; Tasks 2-3 backend-dev; Tasks 4-6 web-dev; Task 7 qa; Task 8 lead. ux-designer signs off Task 6 (Settings, Today) at 390px and 1280px in both themes.

**Commands** (from the repo root):
- chess tests: `pnpm --filter @mychess/chess exec vitest run src/training`
- domain tests: `pnpm --filter @mychess/domain exec vitest run src/training`
- db tests (Docker): `pnpm --filter @mychess/db exec vitest run src/training`
- web component tests: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts <path>`
- typecheck everything: `pnpm -r typecheck`
- before each commit: `node quality/fix.mjs`, then the typecheck and the changed packages' tests.

---

## File map

| File | Change |
| --- | --- |
| `packages/chess/src/training/queue.ts` | `QueueInput.learnedToday` map, `newPerDayOf`; `newPerDayIn`, `newMovesLeft(input, limits, id)`; new moves capped per repertoire |
| `packages/chess/src/training/learn-plan.ts` | `learnPlan` takes `limitOf(repertoireId)` and counts per repertoire |
| `packages/chess/src/training/training-day.ts` | `TrainingDay.learnedToday` map, `newPerDayOf`; `allowanceIn`, `newPerDayOfRepertoire`, `nextLearnRepertoire`; `learnLines`/`learnStart` narrowed; `LearnedMove.repertoireId` |
| `packages/chess/src/index.ts`, `training/training.ts` | export the new functions; drop `allowance` |
| `packages/domain/src/training.ts` | `TRAINING_ISSUES.repertoireNewPerDay`, `repertoireNewPerDaySchema` |
| `packages/db/src/training-schema.ts` | `reviews.learnedFromRepertoireId`; `repertoireTrainingSettings` table |
| `packages/db/drizzle/*` | generated migration |
| `packages/db/src/training/results.ts` | `learn` stores the repertoire |
| `packages/db/src/training/reviews.ts` | `learnedByRepertoireBetween` replaces `learnedBetween` |
| `packages/db/src/training/settings.ts` | `repertoireNewPerDay`, `setRepertoireNewPerDay` |
| `packages/db/src/training/snapshot.ts` | `learnedToday` map, `newPerDayOf` map |
| `apps/web/src/lib/training-day.ts`, `lib/training-data.ts`, `lib/learn-scope.ts` | carry the maps |
| `apps/web/src/server/training.ts` | snapshot to day and data; `TrainNow.learn.newPerDay`; `TodaySummary.learnRepertoireId`; `repertoireLimits` |
| `apps/web/src/app/training/result-queue.ts` | `learnedIn` keeps `repertoireId` |
| `apps/web/src/app/today/today-hero.tsx` | Learn links to the next repertoire |
| `apps/web/src/app/repertoire-view/summary-line.tsx` | limit text uses the repertoire's number |
| `apps/web/src/app/settings/training-form.tsx`, `actions.ts`, `page.tsx` | per-repertoire rows, parse and save |
| `apps/web/src/i18n/messages/en.json` | new text |
| `apps/web/e2e/…` | one journey |
| `docs/CONTEXT.md` | allowance is per repertoire |

---

### Task 1: The allowance per repertoire (`packages/chess`)

**Files:**
- Modify: `packages/chess/src/training/queue.ts`
- Modify: `packages/chess/src/training/learn-plan.ts`
- Modify: `packages/chess/src/training/training-day.ts`
- Modify: `packages/chess/src/training/training.ts`, `packages/chess/src/index.ts` (exports)
- Test: `packages/chess/src/training/queue.test.ts`, `learn-plan.test.ts`, `training-day.test.ts`, `today-rows.test.ts`

- [ ] **Step 1: Update the existing tests' fixtures to the new shapes**

Every fixture that builds a `TrainingDay` or `QueueInput` with `learnedToday: <number>` changes to a map, and gains `newPerDayOf`:

```ts
// before
learnedToday: 0,
// after
learnedToday: new Map(),
newPerDayOf: new Map(),
```

A fixture with `learnedToday: 3` for repertoire `'r1'` becomes `learnedToday: new Map([['r1', 3]])`. Every `learnPlan(reps, tracked, 10)` call becomes `learnPlan(reps, tracked, () => 10)`; `Number.POSITIVE_INFINITY` becomes `() => Number.POSITIVE_INFINITY`. Every `LearnedMove` literal `{ key, at }` gains `repertoireId` (the repertoire the test learns it in). Find them with:

Run: `rg -n "learnedToday|learnPlan\(|LearnedMove|withLearned" packages/chess/src --glob "*.test.ts"`

- [ ] **Step 2: Write the failing tests for the new rule**

In `training-day.test.ts` (reuse the file's existing graph builders; `twoRepertoires` below stands for two active repertoires `a` and `b`, in that learn order, each with at least 12 untracked own moves and no shared keys, built as the file builds its other fixtures):

```ts
describe('the allowance per repertoire (R-238)', () => {
  const day = (over: Partial<TrainingDay> = {}): TrainingDay => ({
    repertoires: twoRepertoires,
    reviews: new Map(),
    tracked: new Set(),
    knownWithoutLearning: new Set(),
    learnedToday: new Map(),
    newPerDayOf: new Map(),
    limits: { reviews: 20, newPerDay: 10 },
    ...over,
  });

  it('gives each repertoire the default when it has no number of its own', () => {
    expect(allowanceIn(day(), 'a')).toBe(10);
    expect(allowanceIn(day(), 'b')).toBe(10);
  });

  it('uses a repertoire’s own number, 0 included', () => {
    const d = day({ newPerDayOf: new Map([['a', 3], ['b', 0]]) });
    expect(allowanceIn(d, 'a')).toBe(3);
    expect(allowanceIn(d, 'b')).toBe(0);
    expect(newPerDayOfRepertoire(d, 'a')).toBe(3);
  });

  it('counts moves learned today only against their repertoire', () => {
    const d = day({ learnedToday: new Map([['a', 10]]) });
    expect(allowanceIn(d, 'a')).toBe(0);
    expect(allowanceIn(d, 'b')).toBe(10);
    expect(repertoireLearn(d, 'a').kind).toBe('limitReached');
    expect(repertoireLearn(d, 'b').kind).toBe('drill');
  });

  it('never goes below zero', () => {
    const d = day({ learnedToday: new Map([['a', 14]]) });
    expect(allowanceIn(d, 'a')).toBe(0);
  });
});

describe('an unscoped learn session (R-239)', () => {
  it('teaches the first repertoire with moves left and allowed, only it', () => {
    const d = day({ learnedToday: new Map([['a', 10]]) });
    expect(nextLearnRepertoire(d)).toBe('b');
    const lines = learnLines(d);
    expect(lines.every((l) => l.repertoireId === 'b')).toBe(true);
    expect(newKeys(lines)).toHaveLength(10);
    expect(toLearnCount(d)).toBe(10);
  });

  it('starts with the first repertoire in learn order when both are allowed', () => {
    expect(nextLearnRepertoire(day())).toBe('a');
    expect(learnLines(day()).every((l) => l.repertoireId === 'a')).toBe(true);
  });

  it('says the limit is reached when every repertoire with moves used its allowance', () => {
    const d = day({ learnedToday: new Map([['a', 10], ['b', 10]]) });
    expect(nextLearnRepertoire(d)).toBeNull();
    expect(learnStart(d).kind).toBe('limitReached');
    expect(toLearnCount(d)).toBe(0);
  });

  it('skips a repertoire set to 0', () => {
    const d = day({ newPerDayOf: new Map([['a', 0]]) });
    expect(nextLearnRepertoire(d)).toBe('b');
  });

  it('keeps a focus on its repertoire, whatever the order', () => {
    const d = day({ focus: { repertoireId: 'b', chapterId: firstChapterOf('b') } });
    expect(learnLines(d).every((l) => l.repertoireId === 'b')).toBe(true);
  });
});

describe('withLearned (R-238)', () => {
  it('counts a move learned today against the repertoire it was learned in', () => {
    const now = new Date('2026-11-29T10:00:00Z');
    const start = new Date('2026-11-29T00:00:00Z');
    const key = firstNewKeyOf('a');
    const next = withLearned(day(), [{ key, repertoireId: 'a', at: now }], start);
    expect(next.learnedToday.get('a')).toBe(1);
    expect(next.learnedToday.get('b')).toBeUndefined();
  });
});
```

`firstChapterOf` and `firstNewKeyOf` are small helpers to add at the top of the describe if the file has none: the first chapter id of that repertoire's graph, and `learnLines` of that repertoire's `repertoireDay`'s first new key.

In `learn-plan.test.ts`:

```ts
it('caps each repertoire at its own limit', () => {
  const plan = learnPlan(twoRepertoires, new Set(), (id) => (id === 'a' ? 2 : 3));
  const count = (id: string) =>
    plan.filter((l) => l.repertoireId === id)
      .flatMap((l) => l.steps).filter((s) => s.kind === 'new').length;
  expect(count('a')).toBe(2);
  expect(count('b')).toBe(3);
});
```

In `queue.test.ts`:

```ts
it('offers new moves up to each repertoire’s allowance left', () => {
  const queue = buildQueue(
    {
      repertoires: twoRepertoires,
      reviews: new Map(),
      learnedToday: new Map([['a', 9]]),
      newPerDayOf: new Map([['b', 2]]),
    },
    NOW,
    { reviews: 20, newPerDay: 10 },
  );
  assert(queue.ok);
  const per = (id: string) => queue.value.newMoves.filter((m) => m.repertoireId === id).length;
  expect(per('a')).toBe(1);
  expect(per('b')).toBe(2);
});
```

And a property test (fast-check, as `queue.test.ts` already uses it if present; otherwise in `training-day.test.ts`): for any `learnedToday` and `newPerDayOf` values in 0..60 over `a` and `b`, `newKeys(learnLines(d))` taught in each repertoire `id` is at most `allowanceIn(d, id)`.

- [ ] **Step 3: Run the tests; they fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/training`
Expected: FAIL, `allowanceIn`, `newPerDayOfRepertoire`, `nextLearnRepertoire` are not exported; type errors on the map fixtures.

- [ ] **Step 4: Implement `queue.ts`**

Replace `learnedToday` in `QueueInput` and the allowance helper:

```ts
export interface QueueInput {
  readonly repertoires: readonly TrainingRepertoire[];
  /** The player's Reviews by review key. */
  readonly reviews: ReadonlyMap<string, ReviewState>;
  /**
   * New moves learned today by the repertoire that taught them (R-238);
   * each counts against that repertoire's allowance only.
   */
  readonly learnedToday: ReadonlyMap<string, number>;
  /**
   * The player's own new-moves-a-day number of a repertoire (R-238); a
   * repertoire without one uses `limits.newPerDay`, the player's default.
   */
  readonly newPerDayOf: ReadonlyMap<string, number>;
  /* `exclude` unchanged */
}

/** R-238: a repertoire's new moves a day: its own number, else the default. */
export const newPerDayIn = (
  input: Pick<QueueInput, 'newPerDayOf'>,
  limits: Pick<QueueLimits, 'newPerDay'>,
  repertoireId: string,
): number => input.newPerDayOf.get(repertoireId) ?? limits.newPerDay;

/** R-238: the new moves today still allows in a repertoire, never below zero. */
export const newMovesLeft = (
  input: Pick<QueueInput, 'newPerDayOf' | 'learnedToday'>,
  limits: Pick<QueueLimits, 'newPerDay'>,
  repertoireId: string,
): number =>
  Math.max(
    0,
    newPerDayIn(input, limits, repertoireId) -
      (input.learnedToday.get(repertoireId) ?? 0),
  );

/** `fresh` cut to what `left` allows in each repertoire, order kept. */
function cappedPerRepertoire(
  fresh: readonly QueueItem[],
  left: (repertoireId: string) => number,
): QueueItem[] {
  const taken = new Map<string, number>();
  return fresh.filter((item) => {
    const n = taken.get(item.repertoireId) ?? 0;
    if (n >= left(item.repertoireId)) return false;
    taken.set(item.repertoireId, n + 1);
    return true;
  });
}
```

In `buildQueue`, replace the `newMoves` line:

```ts
      newMoves: cappedPerRepertoire(fresh, (id) =>
        newMovesLeft(input, limits, id),
      ),
```

Update the `buildQueue` doc comment: "and new moves up to what is left of each repertoire's allowance today (R-238)".

- [ ] **Step 5: Implement `learn-plan.ts`**

```ts
interface Planner {
  /** Keys tracked before or planned to learn in this plan. */
  readonly planned: Set<string>;
  /** A repertoire's limit of new moves in this plan (R-238). */
  readonly limitOf: (repertoireId: string) => number;
  /** New moves planned so far, by repertoire. */
  readonly used: Map<string, number>;
}

/** The new moves `repertoireId` may still get in this plan. */
const leftIn = (planner: Planner, repertoireId: string): number =>
  planner.limitOf(repertoireId) - (planner.used.get(repertoireId) ?? 0);

function stepOf(
  repertoire: TrainingRepertoire,
  move: RepertoireMove,
  planner: Planner,
): LearnPlanStep {
  const key = moveKey(move.from, move.san);
  if (!isPlayerMove(repertoire.graph, move))
    return { kind: 'opponent', move, key };
  if (planner.planned.has(key) || leftIn(planner, repertoire.id) <= 0)
    return { kind: 'known', move, key };
  planner.planned.add(key);
  planner.used.set(repertoire.id, (planner.used.get(repertoire.id) ?? 0) + 1);
  return { kind: 'new', move, key };
}

function planPath(
  repertoire: TrainingRepertoire,
  path: readonly RepertoireMove[],
  planner: Planner,
): LearnPlanStep[] {
  const steps = path.map((move) => stepOf(repertoire, move, planner));
  const last = steps.findLastIndex((s) => s.kind === 'new');
  return steps.slice(0, last + 1);
}

/**
 * The lines to learn, at most `limitOf(id)` new moves for each repertoire
 * (R-238), over the active repertoires in the given order, or only the
 * `focus` chapter or line (R-206). Keys in `tracked` are never planned again.
 */
export function learnPlan(
  repertoires: readonly TrainingRepertoire[],
  tracked: ReadonlySet<string>,
  limitOf: (repertoireId: string) => number,
  focus?: LearnFocus,
): LearnLine[] {
  const planner: Planner = { planned: new Set(tracked), limitOf, used: new Map() };
  const plan: LearnLine[] = [];
  for (const { repertoire, chapter, path } of candidateLines(repertoires, focus)) {
    if (leftIn(planner, repertoire.id) <= 0) continue;
    const steps = planPath(repertoire, path, planner);
    if (steps.length > 0)
      plan.push({
        repertoireId: repertoire.id,
        chapterId: chapter.id,
        rootKey: chapter.rootKey,
        steps,
      });
  }
  return plan;
}
```

Update the file header: "The caller orders the repertoires (domain learnOrder) and gives each repertoire's allowance left today (R-238)."

- [ ] **Step 6: Implement `training-day.ts`**

In `TrainingDay`, replace `learnedToday` and add `newPerDayOf`:

```ts
  /** Moves learned, not skipped, today, by the repertoire that taught them (R-147, R-238). */
  readonly learnedToday: ReadonlyMap<string, number>;
  /** The player's own new-moves-a-day number of a repertoire; the rest use `limits.newPerDay` (R-238). */
  readonly newPerDayOf: ReadonlyMap<string, number>;
```

`LearnedMove` gains the repertoire:

```ts
export interface LearnedMove {
  readonly key: string;
  /** The repertoire whose learn pass taught it: its allowance counts it (R-238). */
  readonly repertoireId: string;
  readonly at: Date;
}
```

Replace `allowance` with:

```ts
type Allowance = Pick<TrainingDay, 'limits' | 'learnedToday' | 'newPerDayOf'>;

/** New moves still allowed today in `repertoireId` (R-62, R-238). */
export const allowanceIn = (day: Allowance, repertoireId: string): number =>
  newMovesLeft(day, day.limits, repertoireId);

/** `repertoireId`'s new moves a day: its own number, else the default (R-238). */
export const newPerDayOfRepertoire = (
  day: Pick<TrainingDay, 'limits' | 'newPerDayOf'>,
  repertoireId: string,
): number => newPerDayIn(day, day.limits, repertoireId);

/**
 * The first active repertoire, in learn order (R-145), with moves left to
 * learn and allowed today; null when none is. An unscoped learn session
 * teaches it alone (R-239).
 */
export function nextLearnRepertoire(day: LearnDay): string | null {
  const next = day.repertoires.find(
    (r) =>
      r.active &&
      learnPlan([r], day.tracked, () => allowanceIn(day, r.id)).length > 0,
  );
  return next?.id ?? null;
}

/** The repertoires a learn session plans: the focus's, else the next one (R-239). */
function learnScope(day: LearnDay): LearnDay['repertoires'] {
  if (day.focus !== undefined) return day.repertoires;
  const next = nextLearnRepertoire(day);
  return next === null
    ? day.repertoires
    : day.repertoires.filter((r) => r.id === next);
}

/**
 * The lines a learn session teaches (R-144, R-145): the next repertoire's
 * in learn order (R-239), or only the day's focus (R-206), each within
 * its repertoire's allowance (R-238).
 */
export const learnLines = (day: LearnDay): LearnLine[] =>
  learnPlan(learnScope(day), day.tracked, (id) => allowanceIn(day, id), day.focus);
```

`movesLeft` passes `() => Number.POSITIVE_INFINITY`. `learnStart` becomes:

```ts
export function learnStart(day: LearnDay): LearnStart {
  if (!movesLeft(day)) return { kind: 'nothingLeft' };
  return learnLines(day).length === 0
    ? { kind: 'limitReached' }
    : { kind: 'drill' };
}
```

In `withLearned`, replace the `learnedToday` line:

```ts
  const learnedToday = new Map(day.learnedToday);
  for (const move of today)
    learnedToday.set(move.repertoireId, (learnedToday.get(move.repertoireId) ?? 0) + 1);
  return {
    ...day,
    reviews,
    tracked: new Set([...day.tracked, ...fresh.map((m) => m.key)]),
    learnedToday,
  };
```

Update the imports (`newPerDayIn` from `./queue`) and the `repertoireDay` doc ("the allowance" is now each repertoire's, kept by id).

- [ ] **Step 7: Exports**

In `training/training.ts` and `src/index.ts`: export `allowanceIn`, `newPerDayOfRepertoire`, `nextLearnRepertoire`, `newPerDayIn`; remove `allowance` wherever it was exported. Run `rg -n "\ballowance\b" packages apps/web/src` and fix any importer (there should be none outside chess).

- [ ] **Step 8: Run the tests; they pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/training`
Expected: PASS. Then `pnpm --filter @mychess/chess typecheck`: PASS. (`packages/db` and `apps/web` do not typecheck yet; Tasks 3-5 fix them.)

- [ ] **Step 9: Commit**

```bash
git add packages/chess
git commit -m "feat(chess): the daily new-move allowance per repertoire (#405, R-238, R-239)"
```

---

### Task 2: Parse a repertoire's number (`packages/domain`)

**Files:**
- Modify: `packages/domain/src/training.ts`
- Test: `packages/domain/src/training.test.ts`

- [ ] **Step 1: Failing test**

```ts
describe('repertoireNewPerDaySchema (R-238)', () => {
  it.each([
    ['', null],
    ['  ', null],
    [undefined, null],
    ['0', 0],
    ['7', 7],
    ['50', 50],
  ])('reads %j as %j', (input, expected) => {
    expect(repertoireNewPerDaySchema.parse(input)).toBe(expected);
  });

  it.each(['-1', '51', '2.5', 'abc'])('refuses %j with the catalogue key', (input) => {
    const parsed = repertoireNewPerDaySchema.safeParse(input);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe(
      TRAINING_ISSUES.repertoireNewPerDay,
    );
  });
});
```

- [ ] **Step 2: Run; fails** — `pnpm --filter @mychess/domain exec vitest run src/training` → FAIL (not exported).

- [ ] **Step 3: Implement**

```ts
export const TRAINING_ISSUES = {
  sessionSize: 'training.settings.sessionSize',
  newPerDay: 'training.settings.newPerDay',
  repertoireNewPerDay: 'training.settings.repertoireNewPerDay',
  learnArrows: 'training.settings.learnArrows',
} as const;

/** A blank form field (or none) is "no number of its own", not 0. */
const blankAsNull = (value: unknown): unknown =>
  value === undefined || (typeof value === 'string' && value.trim() === '')
    ? null
    : value;

/**
 * R-238: a repertoire's own new moves a day, 0 to 50, or null for "use the
 * player's default".
 */
export const repertoireNewPerDaySchema = z.preprocess(
  blankAsNull,
  wholeNumber(0, 50, TRAINING_ISSUES.repertoireNewPerDay).nullable(),
);
```

Export `repertoireNewPerDaySchema` from `packages/domain/src/index.ts` beside `trainingSettingsSchema`.

- [ ] **Step 4: Run; passes.** Same command → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(domain): parse a repertoire's own new moves a day (#405)"`

---

### Task 3: Store attribution and the per-repertoire numbers (`packages/db`)

**Files:**
- Modify: `packages/db/src/training-schema.ts`
- Create: the migration `drizzle-kit` generates under `packages/db/drizzle/`
- Modify: `packages/db/src/training/results.ts`, `reviews.ts`, `settings.ts`, `snapshot.ts`, `packages/db/src/index.ts`
- Test: `packages/db/src/training/results.test.ts`, `reviews.test.ts`, `settings.test.ts`, `snapshot.test.ts`

- [ ] **Step 1: Schema**

In `training-schema.ts`, import `uuid` and `repertoires` (from `./schema`, as `accounts` is), and add to `reviews`:

```ts
    /**
     * The repertoire whose learn pass started this Review (R-238): its
     * daily allowance counts the move. Null for "I know this", for Reviews
     * learned before #405, and once that repertoire is deleted.
     */
    learnedFromRepertoireId: uuid('learned_from_repertoire_id').references(
      () => repertoires.id,
      { onDelete: 'set null' },
    ),
```

and a table:

```ts
/**
 * A player's own new moves a day for one repertoire they train (R-238); no
 * row means the player's default (`accounts.new_per_day`). A row for a
 * repertoire the player no longer trains is never read.
 */
export const repertoireTrainingSettings = pgTable(
  'repertoire_training_settings',
  {
    playerId: text('player_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    repertoireId: uuid('repertoire_id')
      .notNull()
      .references(() => repertoires.id, { onDelete: 'cascade' }),
    newPerDay: integer('new_per_day').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.repertoireId] }),
    check(
      'repertoire_training_settings_new_per_day_check',
      between(t.newPerDay, 0, 50),
    ),
  ],
);
```

Export `repertoireTrainingSettings` wherever `reviews` is exported for the schema (follow `reviews`).

- [ ] **Step 2: Generate and review the migration**

Run: `pnpm --filter @mychess/db db:generate`
Expected: one new SQL file that adds `learned_from_repertoire_id` with `ON DELETE set null` and creates `repertoire_training_settings` with its primary key, both foreign keys (cascade) and the check. Read it; no other table may change.

- [ ] **Step 3: Failing tests**

`results.test.ts` (follow the file's existing "a learned result" test and its fixtures):

```ts
it('records which repertoire taught a learned move (R-238)', async () => {
  // a learned result for repertoire `own.id`, as the file's learned test sends it
  const row = await reviewRow(db, player.id, moveKey);
  expect(row.learnedFromRepertoireId).toBe(own.id);
});

it('leaves it null for "I know this"', async () => {
  // mark a move known, as the file's skip test does
  const row = await reviewRow(db, player.id, skippedKey);
  expect(row.learnedFromRepertoireId).toBeNull();
});

it('nulls it when the repertoire is deleted', async () => {
  // learn in own, then delete own with the repository's delete
  const row = await reviewRow(db, player.id, moveKey);
  expect(row.learnedFromRepertoireId).toBeNull();
});
```

(`reviewRow` selects the `reviews` row by player and key; add it to the test file if absent.)

`reviews.test.ts`:

```ts
it('counts moves learned in [from, to) by the repertoire that taught them', async () => {
  // two learned in A and one in B today, one in A yesterday, one skipped today
  expect(await learnedByRepertoireBetween(db, player.id, dayStart, dayEnd)).toEqual(
    new Map([[a.id, 2], [b.id, 1]]),
  );
});
```

`settings.test.ts`:

```ts
it('stores, reads and clears a repertoire’s own number (R-238)', async () => {
  await setRepertoireNewPerDay(db, player.id, new Map([[a.id, 3], [b.id, 0]]), NOW);
  expect(await repertoireNewPerDay(db, player.id)).toEqual(new Map([[a.id, 3], [b.id, 0]]));
  await setRepertoireNewPerDay(db, player.id, new Map([[a.id, null], [b.id, 5]]), NOW);
  expect(await repertoireNewPerDay(db, player.id)).toEqual(new Map([[b.id, 5]]));
});

it('ignores a repertoire the player does not train', async () => {
  await setRepertoireNewPerDay(db, player.id, new Map([[othersRepertoire.id, 4]]), NOW);
  expect(await repertoireNewPerDay(db, player.id)).toEqual(new Map());
});

it('reads only repertoires the player trains now', async () => {
  // set a number on an assigned repertoire, then unassign it
  expect(await repertoireNewPerDay(db, player.id)).toEqual(new Map());
});
```

`snapshot.test.ts`: the snapshot's `learnedToday` is the map above and `newPerDayOf` holds the stored numbers.

- [ ] **Step 4: Run; fail.** `pnpm --filter @mychess/db exec vitest run src/training` → FAIL.

- [ ] **Step 5: Implement**

`results.ts`: `learn(rec, moveKey, repertoireId, at)` sets `learnedFromRepertoireId: repertoireId` in `.values({...})`; the caller at line ~156 passes `result.repertoireId`.

`reviews.ts`, replacing `learnedBetween`:

```ts
const learnedRowsSchema = z.array(
  z.object({ repertoireId: z.string(), n: z.number().int() }),
);

/**
 * How many moves the player learned (not skipped) in [from, to), by the
 * repertoire that taught them (R-147, R-238). Moves without one (learned
 * before #405, or its repertoire deleted) count against none.
 */
export async function learnedByRepertoireBetween(
  db: Executor,
  playerId: string,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const rows = learnedRowsSchema.parse(
    await db
      .select({ repertoireId: reviews.learnedFromRepertoireId, n: count() })
      .from(reviews)
      .where(
        and(
          eq(reviews.playerId, playerId),
          gte(reviews.learnedAt, from),
          lt(reviews.learnedAt, to),
          isNotNull(reviews.learnedFromRepertoireId),
        ),
      )
      .groupBy(reviews.learnedFromRepertoireId),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.n]));
}
```

Delete `countRowsSchema` if nothing else uses it (knip will say).

`settings.ts`:

```ts
/** The player's own new moves a day by repertoire, for the repertoires they train now (R-238). */
export async function repertoireNewPerDay(
  db: Executor,
  playerId: string,
): Promise<Map<string, number>> {
  const trained = await trainedIds(db, playerId);
  const rows = await db
    .select({
      repertoireId: repertoireTrainingSettings.repertoireId,
      newPerDay: repertoireTrainingSettings.newPerDay,
    })
    .from(repertoireTrainingSettings)
    .where(eq(repertoireTrainingSettings.playerId, playerId));
  return new Map(
    rows
      .filter((r) => trained.has(r.repertoireId))
      .map((r) => [r.repertoireId, r.newPerDay]),
  );
}

/**
 * Stores the player's own numbers, already parsed with
 * repertoireNewPerDaySchema: a number is set, null deletes the row (the
 * default applies). Repertoires the player does not train are ignored.
 */
export async function setRepertoireNewPerDay(
  db: Executor,
  playerId: string,
  numbers: ReadonlyMap<string, number | null>,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const trained = await trainedIds(tx, playerId);
    for (const [repertoireId, newPerDay] of numbers) {
      if (!trained.has(repertoireId)) continue;
      const row = and(
        eq(repertoireTrainingSettings.playerId, playerId),
        eq(repertoireTrainingSettings.repertoireId, repertoireId),
      );
      if (newPerDay === null) {
        await tx.delete(repertoireTrainingSettings).where(row);
      } else {
        await tx
          .insert(repertoireTrainingSettings)
          .values({ playerId, repertoireId, newPerDay, updatedAt: now })
          .onConflictDoUpdate({
            target: [repertoireTrainingSettings.playerId, repertoireTrainingSettings.repertoireId],
            set: { newPerDay, updatedAt: now },
          });
      }
    }
  });
}

/** The ids of the repertoires the player trains now. */
const trainedIds = async (db: Executor, playerId: string): Promise<Set<string>> =>
  new Set((await trainingEntries(db, playerId)).map((e) => e.repertoire.id));
```

(`trainingEntries` is in `./entries`.) Export both functions from `packages/db/src/index.ts` beside `setTrainingSettings`.

`snapshot.ts`: `TrainingSnapshot.learnedToday: ReadonlyMap<string, number>` and `newPerDayOf: ReadonlyMap<string, number>`; in `trainingSnapshot` read `learnedByRepertoireBetween(tx, playerId, dayStart(now), dayEnd(now))` and `repertoireNewPerDay(tx, playerId)`.

If a db test enumerates every table with a `player_id` (account deletion, R-40), add `repertoire_training_settings` there.

- [ ] **Step 6: Run; pass.** `pnpm --filter @mychess/db exec vitest run src/training` and the account-deletion test file → PASS; `pnpm --filter @mychess/db typecheck` → PASS.

- [ ] **Step 7: Commit** — `git commit -m "feat(db): which repertoire taught a move, and a repertoire's own new moves a day (#405)"`

---

### Task 4: Carry the maps through the web (`apps/web` plumbing)

**Files:**
- Modify: `apps/web/src/lib/training-day.ts`, `lib/training-data.ts`, `lib/learn-scope.ts`
- Modify: `apps/web/src/server/training.ts`
- Modify: `apps/web/src/app/training/result-queue.ts`
- Modify: `apps/web/src/app/repertoire-view/summary-line.tsx`, `repertoire-view/test-training.ts`
- Test: `apps/web/src/lib/training-day.test.ts`, `app/training/result-queue.test.ts`, `app/repertoire-view/summary-line.test.tsx`

- [ ] **Step 1: Failing tests**

`result-queue.test.ts`:

```ts
it('keeps the repertoire a queued move was learned in (R-238)', () => {
  expect(learnedIn([learnedResult({ moveKey: 'k', repertoireId: 'r1' })])).toEqual([
    { key: 'k', repertoireId: 'r1', at: expect.any(Date) },
  ]);
});
```

`summary-line.test.tsx`: with `learn: { …, newPerDay: 3 }` and `limitReached: true`, the text is `Daily limit reached: 3 new moves a day.`

`lib/training-day.test.ts`: `dayOf` with `learnedToday: [['r1', 2]]` and `newPerDayOf: [['r1', 5]]` gives `allowanceIn(day, 'r1') === 3`.

- [ ] **Step 2: Run; fail.**

- [ ] **Step 3: Implement**

`lib/training-day.ts` `DayParts`:

```ts
  /** New moves learned today by repertoire (R-238). */
  readonly learnedToday: Iterable<readonly [string, number]>;
  /** The player's own new moves a day by repertoire (R-238). */
  readonly newPerDayOf: Iterable<readonly [string, number]>;
```

`trainingDay` sets `learnedToday: new Map(parts.learnedToday)`, `newPerDayOf: new Map(parts.newPerDayOf)`. `dayOf`'s `Pick` adds `'newPerDayOf'`.

`lib/training-data.ts` `TrainingData`: `learnedToday: readonly (readonly [string, number])[]` and `newPerDayOf: readonly (readonly [string, number])[]`, each with a one-line doc as above.

`lib/learn-scope.ts`:

```ts
export interface LearnScope {
  readonly tracked: readonly string[];
  /** Moves learned today in this repertoire (R-238). */
  readonly learnedToday: number;
  /** This repertoire's new moves a day: its own number, else the default (R-238). */
  readonly newPerDay: number;
  readonly limits: QueueLimits;
}
```

and `learnDayOf` sets `learnedToday: new Map([[repertoireId, scope.learnedToday]])`, `newPerDayOf: new Map([[repertoireId, scope.newPerDay]])`.

`server/training.ts`: `snapshotDay` passes `learnedToday: snapshot.learnedToday`, `newPerDayOf: snapshot.newPerDayOf` (Maps are iterables of pairs); `snapshotData` passes `[...snapshot.learnedToday]` and `[...snapshot.newPerDayOf]`; `trainNow`'s `learn` becomes:

```ts
    learn: {
      tracked: trackedIn(graph, day.tracked),
      learnedToday: day.learnedToday.get(id) ?? 0,
      newPerDay: newPerDayOfRepertoire(day, id),
      limits: day.limits,
    },
```

`result-queue.ts` `learnedIn` maps `{ key: r.moveKey, repertoireId: r.repertoireId, at: r.answeredAt }`.

`summary-line.tsx`: `limit('limitReached', { count: training.learn.newPerDay })`. Update `test-training.ts` fixtures (`learnedToday: 0, newPerDay: 10`).

Fix every remaining type error: `pnpm --filter @mychess/web typecheck`.

- [ ] **Step 4: Run; pass.** The three test files and `typecheck` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(web): carry each repertoire's allowance to training and the repertoire page (#405)"`

---

### Task 5: Today's hero learns the next repertoire (R-239)

**Files:**
- Modify: `apps/web/src/server/training.ts` (`TodaySummary`, `loadTodaySummary`)
- Modify: `apps/web/src/app/today/today-hero.tsx`
- Test: `apps/web/src/app/today/today-hero.test.tsx`

- [ ] **Step 1: Failing test**

```ts
it('links Learn to the next repertoire with moves left (R-239)', () => {
  renderHero('learn', { ...SUMMARY, toLearn: 4, learnRepertoireId: 'r-2' });
  expect(
    screen.getByRole('link', { name: 'Learn 4 new moves' }).getAttribute('href'),
  ).toBe(trainingPath('learn', 'r-2'));
});
```

(Use the file's existing render helper and summary fixture; add `learnRepertoireId: null` to the fixture.)

- [ ] **Step 2: Run; fail.**

- [ ] **Step 3: Implement**

`TodaySummary` gains:

```ts
  /** The repertoire the hero's Learn teaches (R-239), or null when none has moves allowed. */
  readonly learnRepertoireId: string | null;
```

`loadTodaySummary` sets `learnRepertoireId: nextLearnRepertoire(day)` (and `null` in the no-snapshot branch). `counts.toLearn` is already that repertoire's count (Task 1's `learnLines`).

`today-hero.tsx`: `LearnLink` takes `repertoireId: string | null` and links `trainingPath('learn', repertoireId ?? undefined)`; `Actions` passes `summary.learnRepertoireId`.

- [ ] **Step 4: Run; pass.**

- [ ] **Step 5: Commit** — `git commit -m "feat(web): Today's Learn opens the next repertoire with moves left (#405, R-239)"`

---

### Task 6: Settings lists each repertoire's number (R-238)

**Files:**
- Modify: `apps/web/src/server/training.ts` (`repertoireLimits`)
- Modify: `apps/web/src/app/settings/page.tsx`, `training-form.tsx`, `actions.ts`
- Modify: `apps/web/src/i18n/messages/en.json`
- Test: `apps/web/src/app/settings/training-form.test.tsx`, `actions.test.ts`, `page.test.tsx`

- [ ] **Step 1: Catalogue**

In `training.settings`:

```json
"newPerDayLabel": "New moves a day (default)",
"perRepertoireTitle": "Per repertoire",
"perRepertoireHint": "Empty uses the default.",
"repertoireNewPerDay": "A repertoire's new moves a day must be empty or a whole number from 0 to 50.",
```

The side reuses `repertoires.list.white` / `repertoires.list.black`; the paused tag reuses `assignment.badge.paused`.

- [ ] **Step 2: Failing tests**

`training-form.test.tsx`:

```ts
const ROWS = [
  { id: 'r-1', name: 'Sicilian', side: 'black', paused: false, newPerDay: null },
  { id: 'r-2', name: 'London', side: 'white', paused: true, newPerDay: 3 },
] as const;

it('lists each repertoire with its own number, the default as placeholder (R-238)', () => {
  renderForm({ settings: { ...SETTINGS, newPerDay: 10 }, repertoires: ROWS });
  const list = screen.getByRole('group', { name: 'Per repertoire' });
  const sicilian = within(list).getByRole<HTMLInputElement>('spinbutton', { name: /Sicilian/u });
  expect(sicilian.value).toBe('');
  expect(sicilian.placeholder).toBe('10');
  expect(sicilian.name).toBe('repertoire:r-1');
  const london = within(list).getByRole<HTMLInputElement>('spinbutton', { name: /London/u });
  expect(london.value).toBe('3');
  expect(within(list).getByText('Paused')).toBeDefined();
  expect(within(list).getByText('Empty uses the default.')).toBeDefined();
});

it('leaves the list out with no repertoires', () => {
  renderForm({ settings: SETTINGS, repertoires: [] });
  expect(screen.queryByRole('group', { name: 'Per repertoire' })).toBeNull();
});

it('marks the refused repertoire’s field', async () => {
  action.mockResolvedValue({ refusal: 'training.settings.repertoireNewPerDay', repertoireId: 'r-2' });
  // submit as the file's other refusal test does
  expect(
    (await screen.findByRole('spinbutton', { name: /London/u })).getAttribute('aria-invalid'),
  ).toBe('true');
});
```

`actions.test.ts`:

```ts
it('saves each repertoire’s number, blank as the default (R-238)', async () => {
  const form = trainingForm({ 'repertoire:r-1': '', 'repertoire:r-2': '3' });
  expect(await updateTrainingSettingsAction({}, form)).toEqual({ saved: true });
  expect(db.setRepertoireNewPerDay).toHaveBeenCalledWith(
    expect.anything(), ACCOUNT.id, new Map([['r-1', null], ['r-2', 3]]), expect.any(Date),
  );
});

it('refuses a number out of range and names the repertoire', async () => {
  const form = trainingForm({ 'repertoire:r-2': '51' });
  expect(await updateTrainingSettingsAction({}, form)).toEqual({
    refusal: 'training.settings.repertoireNewPerDay',
    repertoireId: 'r-2',
  });
  expect(db.setTrainingSettings).not.toHaveBeenCalled();
  expect(db.setRepertoireNewPerDay).not.toHaveBeenCalled();
});
```

(`trainingForm` builds the FormData with valid `sessionSize`, `newPerDay` plus the given fields; follow the file's existing mocks of `@mychess/db`.)

- [ ] **Step 3: Run; fail.**

- [ ] **Step 4: Implement**

`server/training.ts`:

```ts
/** A repertoire the player trains, as Settings lists its own new moves a day (R-238). */
export interface RepertoireLimit {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  readonly paused: boolean;
  /** Its own number, or null for the default. */
  readonly newPerDay: number | null;
}

/** Every repertoire the session account trains, in learn order, with its own number. */
export async function repertoireLimits(account: Account): Promise<RepertoireLimit[]> {
  const read = await allSnapshot(account);
  if (read === undefined) return [];
  const { entries, newPerDayOf } = read.snapshot;
  return entries.map(({ repertoire, name, side }) => ({
    id: repertoire.id,
    name,
    side,
    paused: !repertoire.active,
    newPerDay: newPerDayOf.get(repertoire.id) ?? null,
  }));
}
```

`actions.ts`:

```ts
/** The form's name of a repertoire's field: `repertoire:<id>`. */
const REPERTOIRE_FIELD = 'repertoire:';

export interface TrainingSettingsState {
  readonly refusal?: TrainingIssue;
  /** The repertoire whose field was refused. */
  readonly repertoireId?: string;
  readonly saved?: boolean;
}

/** Each repertoire's field, parsed: its number, null for blank, or the first refused id. */
function repertoireNumbers(
  form: FormData,
): { readonly ok: true; readonly value: Map<string, number | null> } | { readonly ok: false; readonly repertoireId: string } {
  const value = new Map<string, number | null>();
  for (const [name, raw] of form.entries()) {
    if (!name.startsWith(REPERTOIRE_FIELD)) continue;
    const id = name.slice(REPERTOIRE_FIELD.length);
    const parsed = repertoireNewPerDaySchema.safeParse(raw);
    if (!parsed.success) return { ok: false, repertoireId: id };
    value.set(id, parsed.data);
  }
  return { ok: true, value };
}
```

In `updateTrainingSettingsAction`, after the existing parse succeeds:

```ts
  const numbers = repertoireNumbers(form);
  if (!numbers.ok)
    return { refusal: TRAINING_ISSUES.repertoireNewPerDay, repertoireId: numbers.repertoireId };
  const now = new Date();
  await setTrainingSettings(getDb(), account.id, settings.data, now);
  await setRepertoireNewPerDay(getDb(), account.id, numbers.value, now);
```

Pass `TRAINING_ISSUES` through `refusalAt` unchanged (the new key is in it but only this path returns it). Keep the function at cyclomatic complexity <= 10: if it grows past, move the two saves into a `saveTraining(account, settings, numbers)` helper.

`training-form.tsx`: `TrainingForm` takes `repertoires: readonly RepertoireLimit[]`. After `LimitFields`, render `RepertoireLimits` when the list is not empty:

```tsx
/** Each repertoire's own new moves a day (R-238), the default as placeholder. */
function RepertoireLimits({
  repertoires,
  fallback,
  invalidId,
  statusId,
}: {
  readonly repertoires: readonly RepertoireLimit[];
  readonly fallback: number;
  readonly invalidId: string | undefined;
  readonly statusId: string;
}): JSX.Element {
  const t = useTranslations();
  const titleId = useId();
  const hintId = useId();
  return (
    <fieldset aria-labelledby={titleId} aria-describedby={hintId} className="flex flex-col gap-2">
      <legend id={titleId} className="font-semibold">
        {t('training.settings.perRepertoireTitle')}
      </legend>
      <p id={hintId} className="text-sm text-fg-muted">
        {t('training.settings.perRepertoireHint')}
      </p>
      <ul className="flex flex-col gap-2">
        {repertoires.map((r) => (
          <RepertoireLimitRow
            key={r.id}
            repertoire={r}
            fallback={fallback}
            invalid={r.id === invalidId}
            statusId={statusId}
          />
        ))}
      </ul>
    </fieldset>
  );
}

function RepertoireLimitRow({
  repertoire,
  fallback,
  invalid,
  statusId,
}: {
  readonly repertoire: RepertoireLimit;
  readonly fallback: number;
  readonly invalid: boolean;
  readonly statusId: string;
}): JSX.Element {
  const t = useTranslations();
  const fieldId = useId();
  return (
    <li className="flex min-h-touch items-center gap-3">
      <label htmlFor={fieldId} className="min-w-0 flex-1 truncate">
        {repertoire.name}
        <span className="text-fg-muted">
          {t('repertoires.list.separator')}
          {t(repertoire.side === 'white' ? 'repertoires.list.white' : 'repertoires.list.black')}
        </span>
        {repertoire.paused ? (
          <span className="ml-2 text-sm text-fg-muted">{t('assignment.badge.paused')}</span>
        ) : null}
      </label>
      <input
        id={fieldId}
        name={`repertoire:${repertoire.id}`}
        type="number"
        inputMode="numeric"
        min={0}
        max={50}
        step={1}
        placeholder={String(fallback)}
        defaultValue={repertoire.newPerDay ?? ''}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? statusId : undefined}
        className="min-h-touch w-32 shrink-0 rounded-control border border-border-strong bg-surface px-3 text-base text-fg aria-invalid:border-error"
      />
    </li>
  );
}
```

In `TrainingForm`, pass `fallback={settings.newPerDay}` and `invalidId={state.repertoireId}`. `page.tsx` loads `repertoireLimits(account)` and passes it as `repertoires`.

- [ ] **Step 5: Run; pass.** The three test files → PASS; `pnpm --filter @mychess/web typecheck` → PASS.

- [ ] **Step 6: UX sign-off.** ux-designer screenshots the Training card and Today at 390px and 1280px, light and dark, with the 1400-2000 persona (several repertoires; one with its own number; one paused if the seed has one). Fix what they flag.

- [ ] **Step 7: Commit** — `git commit -m "feat(web): Settings sets each repertoire's new moves a day (#405, R-238)"`

---

### Task 7: E2E journey

**Files:**
- Modify or create under `apps/web/e2e/` beside the existing training journeys (find them: `rg -l "Learn .* new moves" apps/web/e2e`)

- [ ] **Step 1: Write the journey** (desktop; tag `@mobile` only if the file's other training journeys are):

1. Sign in a fresh player with two own repertoires A and B (as the existing training E2E seeds them), default 10.
2. Settings: set B to 3, Save, "Saved" shows; reload, B's field reads 3, A's is empty with placeholder 10.
3. Learn A from its repertoire page until the session ends; A's page then shows "Daily limit reached: 10 new moves a day."
4. B's page still offers "Learn 3 new moves" (`repertoires.summary.learnToday` text); Today's hero Learn links to `/training?mode=learn&r=<B>` (assert the `href` via `trainingPath`'s format).

- [ ] **Step 2: Run it** — `pnpm --filter @mychess/web test:e2e <file>` → PASS.

- [ ] **Step 3: Commit** — `git commit -m "test(e2e): each repertoire learns within its own daily limit (#405)"`

---

### Task 8: Docs, gate, close

- [ ] **Step 1:** `docs/CONTEXT.md`: wherever the daily new-move allowance (Allowance) is defined, say it is per repertoire: the repertoire's own number from Settings, else the player's default; a move counts against the repertoire that taught it (R-238).
- [ ] **Step 2:** Spec amendments already made (export unchanged; rows for repertoires no longer trained are kept but never read). Re-read the spec against the code once.
- [ ] **Step 3:** Run the full gate: `node quality/gate.mjs check`; grep its log for PASSED before committing.
- [ ] **Step 4:** Commit docs, push, `mp-code-review` on the slice's diff, `improve-codebase-architecture` on its files, `retro`; close #405 with the acceptance checked.
