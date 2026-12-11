# Faster game analysis, saved with the game (#473) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The analysis of an Imported game runs four engines in parallel on fixed quarters of the game (about 10 s for a 40-move game on a recent laptop, under a minute on a mid-range phone) and, once finished, is saved with the game, so reopening the game shows it at once with no Analyse button (R-289, R-290, R-291).

**Architecture:** `packages/chess` gains the split (`splitIntoParts`, `ENGINE_PARTS`), an `analyseGame` that accepts gaps, and the rule the server applies before saving (`checkSavedAnalysis`, refusals as `Result` values with catalogue keys, plus the zod shape `positionEvaluationsSchema`). `packages/db` gains the `game_analyses` table (one row per Imported game, cascading with the game and so with the account), a repository (`savedAnalysis`, `saveAnalysis`) and the export's `analysis`. In `apps/web` an engine pool (`runParts`) walks each part in its own worker; the run reducer keeps evaluations by ply with gaps; the viewer saves a finished run once through `saveGameAnalysisAction`, starts in `done` from a saved analysis, and the page prefetches the engine only when nothing is saved.

**Tech Stack:** TypeScript, chess.js 1.4.0, zod 4, fast-check, Drizzle ORM 0.45 + drizzle-kit 0.31, Postgres 18 (Testcontainers), React 19 / Next.js App Router, next-intl, Vitest + Testing Library, Playwright, Stockfish.js 19.0.1 lite single-threaded.

**Spec:** `docs/superpowers/specs/2026-12-02-faster-saved-game-analysis-design.md` (#473, epic #469). ADR 0011. Rulings R-286 to R-291. Builds on slice 1 (`docs/superpowers/plans/2026-12-02-engine-game-analysis-slice-1.md`), as revised in review (commits 1c77df63, 9e65dc57, 8ab9d806).

**Determinism (R-290):** every part gets a new worker, so each part starts with an empty hash and walks its positions forward in order; an uninterrupted analysis is therefore the same on every device, whatever the device's speed or core count. Continue after Stop (or Try again after a failure) resumes each part at its first missing ply with a new worker: the rest of that part is searched from a fresh hash, so a resumed analysis can differ in the last digits from an uninterrupted one. That is the documented trade-off; it is written in `engine-pool.ts`'s comment.

**Notes for the lead (read before starting):**
- **Empty best line.** The spec says a best line "is empty only for a position with no legal move". The browser also scores a position with insufficient material (bare kings) without the engine, with an empty line (`terminalScore`, slice 1). A literal rule would refuse to save every game that ends in insufficient material. This plan implements "empty only for a position the game ends in on the board (`terminalScore` is not null: checkmate, stalemate, insufficient material)", which matches what the browser sends. A position with no legal move is one of those, so the spec's case holds. If the owner wants the literal wording, the browser must instead leave insufficient-material positions to the engine; tell the owner before Task 3.
- **Long engine lines.** Stockfish's principal variation can exceed 40 moves in simple endings. The server refuses lines over 40 (spec), so the pool keeps the first `BEST_LINE_MAX` (40) moves of each line before it reports it (Task 7). The panel shows the line; 40 moves is far more than it needs.
- **Focus.** Slice 1's summary takes the focus when it appears and the focus was lost. A saved analysis appears on page load, where the focus is always on the body, so it would jump past the header. Task 10 passes `fromSave` so a saved analysis takes no focus.

**Working rules (CLAUDE.md, docs/agent-team.md):** edit source with Edit/Write only; tests with the code, test first; no `any`, no `!`, no suppression comments; complexity <= 10; no gate config edits; every user-visible string in `apps/web/src/i18n/messages/en.json`; migrations generated, reviewed, never edited once on `main`. Before each commit: `node quality/gate.mjs check --static` and the changed packages' tests, chained with `&&`, never piped. Commits reference `#473`. Only the lead commits.

**Running tests (docs/quality-gates.md):** chess `pnpm --filter @mychess/chess exec vitest run <file>`; db `pnpm --filter @mychess/db exec vitest run test/<name>` (Docker); web component and server tests from `apps/web`: `pnpm exec vitest run --config vitest.component.config.ts <file>`; web feature tests from `apps/web`: `pnpm exec vitest run --config vitest.feature.config.ts <file>` (Docker). Never `pnpm --filter @mychess/web exec vitest`.

**Amendments during execution (2026-12-02; they override the task text below):**
- `BEST_LINE_MAX` is 6, not 40 (the page shows at most 6 plies); every "40 moves" below reads 6.
- Saved-analysis refusal reasons: `analysis.tooLong`, `analysis.wrongCount`, `analysis.scoreOutOfRange`, `analysis.bestTooLong`, `analysis.bestIllegal`, `analysis.notAsOnBoard` (chess), `analysis.alreadyAnalysed`, `analysis.gameMissing` (db); `wonNotCheckmate` and `bestMissing` no longer exist. R-292: games over 1,200 plies are not saved (`SAVED_ANALYSIS_MAX_PLIES`).
- `saveAnalysis(db, playerId, gameId, { record, now, positionCount })` (as built, #475): `positionCount` lets it replace a row that does not read or fit (R-295). `hasSavedAnalysis` was dropped; `completeEvaluations(state, positionCount)` names positions, not moves. Saving applies to Imported games only; a Broadcast game (once called "Opponents' games") is not saved. The timings above are estimates; see #473 for what was measured.
- R-293: the save action counts every attempt, 10 a minute per account, before parsing; over the limit it answers `rateLimited`.
- Reading a saved analysis runs only the cheap checks (count, shapes, bounds), never the board replay.

---

## File structure

| File | Responsibility |
| --- | --- |
| `packages/chess/src/analysis/parts.ts` | `splitIntoParts(count, parts)`, `PartRange` |
| `packages/chess/src/analysis/game-analysis.ts` | `ENGINE_PARTS` beside `ENGINE_NODES_PER_POSITION` (comments cite R-290); `analyseGame` with gaps |
| `packages/chess/src/analysis/saved-analysis.ts` | `positionEvaluationsSchema`, `BEST_LINE_MAX`, `checkSavedAnalysis`, `SavedAnalysisRefusal` |
| `packages/chess/src/index.ts` | exports the above |
| `packages/db/src/schema/game-analyses.ts` | Drizzle table `game_analyses` |
| `packages/db/src/schema/index.ts` | exports it |
| `packages/db/migrations/0030_*.sql` (+ `meta/`) | generated migration |
| `packages/db/src/game-analyses.ts` | `savedAnalysis`, `saveAnalysis`, row schema |
| `packages/db/src/imported-games.ts` | `exportedGameRows` left-joins the analysis |
| `packages/db/src/account-export.ts` | `AccountExport.games[].analysis` |
| `packages/db/src/index.ts` | exports the repository |
| `apps/web/src/app/engine/stockfish-engine.ts` | `ENGINE_FILES.wasm`, `ENGINE_ID` |
| `apps/web/src/app/engine/engine-pool.ts` | `runParts`: one engine per part, in parallel |
| `apps/web/src/app/games/[id]/analysis-run.ts` | evaluations by ply with gaps; `analysedRun`, `completeEvaluations` |
| `apps/web/src/app/games/[id]/use-game-analysis.ts` | the hook on the pool, starting from a saved run |
| `apps/web/src/app/games/[id]/eval-graph.tsx` | draws runs of analysed positions, gaps left open |
| `apps/web/src/app/games/[id]/analysis-panel.tsx` | `fromSave`: a saved summary takes no focus |
| `apps/web/src/app/games/[id]/game-viewer.tsx` | reads gaps, saves once when done, starts from a saved analysis |
| `apps/web/src/app/games/[id]/actions.ts` | `saveGameAnalysisAction(id, evaluations)` |
| `apps/web/src/app/games/[id]/page.tsx` | loads the saved analysis; prefetches the engine when there is none |
| `apps/web/src/server/game-analysis.ts` | `myGameAnalysis`, `saveMyGameAnalysis` (parse, check, save) |
| `apps/web/src/i18n/messages/en.json` | `analysis.*` refusal keys |
| `apps/web/test/feature/game-analysis.test.ts` | the save action end to end on a real database |
| `apps/web/e2e/game-analysis.spec.ts` | analyse, reload, shown at once |
| `docs/adr/0011-engine-analysis-in-the-browser.md` | status line notes R-290 |

Task order: chess (1-3), db (4-6), web engine and run (7-8), server and save action (9), viewer and page (10), E2E and records (11). Each task leaves the workspace compiling, so each commit passes the static gate.

---

### Task 1: The game's fixed parts

**Files:**
- Create: `packages/chess/src/analysis/parts.ts`
- Test: `packages/chess/src/analysis/parts.test.ts`
- Modify: `packages/chess/src/analysis/game-analysis.ts` (add `ENGINE_PARTS`, reword `ENGINE_NODES_PER_POSITION`'s comment)
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Write the failing test** (`packages/chess/src/analysis/parts.test.ts`)

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENGINE_PARTS } from './game-analysis';
import { splitIntoParts } from './parts';

const sizes = (count: number, parts: number): number[] =>
  splitIntoParts(count, parts).map(({ start, end }) => end - start);

describe('splitIntoParts (R-290)', () => {
  it('splits a 41-move game into four quarters, the larger first', () => {
    expect(splitIntoParts(82, ENGINE_PARTS)).toEqual([
      { start: 0, end: 21 },
      { start: 21, end: 42 },
      { start: 42, end: 62 },
      { start: 62, end: 82 },
    ]);
  });

  it('gives one part per position when there are fewer positions than parts', () => {
    expect(splitIntoParts(3, 4)).toEqual([
      { start: 0, end: 1 },
      { start: 1, end: 2 },
      { start: 2, end: 3 },
    ]);
    expect(splitIntoParts(0, 4)).toEqual([]);
  });

  it('covers every position once, in order, in parts that differ by at most one', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 1, max: 8 }),
        (count, parts) => {
          const ranges = splitIntoParts(count, parts);
          expect(ranges).toHaveLength(Math.min(count, parts));
          let next = 0;
          for (const { start, end } of ranges) {
            expect(start).toBe(next);
            expect(end).toBeGreaterThan(start);
            next = end;
          }
          expect(next).toBe(count);
          const s = sizes(count, parts);
          expect(s).toEqual(s.toSorted((a, b) => b - a));
          expect((s[0] ?? 0) - (s.at(-1) ?? 0)).toBeLessThanOrEqual(1);
        },
      ),
    );
  });

  it('refuses a count or a number of parts that cannot be', () => {
    expect(() => splitIntoParts(-1, 4)).toThrow(RangeError);
    expect(() => splitIntoParts(1.5, 4)).toThrow(RangeError);
    expect(() => splitIntoParts(10, 0)).toThrow(RangeError);
    expect(() => splitIntoParts(10, 2.5)).toThrow(RangeError);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/parts.test.ts`
Expected: FAIL, cannot resolve `./parts` (and `ENGINE_PARTS` is not exported).

- [ ] **Step 3: Implement `parts.ts`**

```ts
/**
 * How a game's positions are shared between engines running side by side
 * (R-290): contiguous parts, the same on every device, so each engine walks
 * its part forward as one engine walked the whole game.
 */

/** Positions `start` up to, not including, `end`. */
export interface PartRange {
  readonly start: number;
  readonly end: number;
}

const isCount = (n: number): boolean => Number.isInteger(n) && n >= 0;

/**
 * The contiguous ranges of `count` positions in `parts` near-equal parts:
 * sizes differ by at most one, the larger ones first. Fewer positions than
 * parts give one part per position; no position gives no part.
 */
export function splitIntoParts(count: number, parts: number): PartRange[] {
  if (!isCount(count) || !isCount(parts) || parts === 0)
    throw new RangeError(
      `${String(count)} positions in ${String(parts)} parts`,
    );
  const used = Math.min(count, parts);
  const size = Math.floor(count / Math.max(1, used));
  const larger = count - size * used;
  const ranges: PartRange[] = [];
  let start = 0;
  for (let part = 0; part < used; part++) {
    const end = start + size + (part < larger ? 1 : 0);
    ranges.push({ start, end });
    start = end;
  }
  return ranges;
}
```

- [ ] **Step 4: Add `ENGINE_PARTS` and reword the budget's comment** in `packages/chess/src/analysis/game-analysis.ts`. Replace the comment and constant of `ENGINE_NODES_PER_POSITION` with:

```ts
/**
 * Nodes the engine searches per position (R-288): about depth 16-18 for
 * Stockfish 19 lite. A fixed count per position, each part of the game on
 * one thread (R-290), gives every device the same analysis. Calibrated in
 * #469 task 11 on a 41-move game (82 positions), production build,
 * Chromium 159 on an Apple M4: 29-31 s on one engine. DevTools CPU
 * throttling does not reach a Web Worker ("only supported for pages, not
 * workers"), so phone figures are computed at 4x slower. R-290 keeps this
 * budget and splits the work instead (ENGINE_PARTS).
 */
export const ENGINE_NODES_PER_POSITION = 400_000;

/**
 * Engines run side by side over a game (R-290): its positions split into
 * this many contiguous parts (splitIntoParts), the same on every device,
 * each walked forward by its own single-threaded worker. Measured in #473
 * on the same 41-move game, Apple M4: 26.7 s on one worker, 10.4 s on
 * four, so a mid-range phone at 4x slower takes about 42 s.
 */
export const ENGINE_PARTS = 4;
```

- [ ] **Step 5: Export** in `packages/chess/src/index.ts`: in the `./analysis/game-analysis` block add `ENGINE_PARTS,` after `ENGINE_NODES_PER_POSITION,`, and after that block add:

```ts
export { splitIntoParts, type PartRange } from './analysis/parts';
```

- [ ] **Step 6: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/parts.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 7: Commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/chess exec vitest run src/analysis && git add packages/chess/src/analysis/parts.ts packages/chess/src/analysis/parts.test.ts packages/chess/src/analysis/game-analysis.ts packages/chess/src/index.ts && git commit -m "feat(chess): a game's positions in four fixed parts (#473, R-290)" -- packages/chess/src/analysis/parts.ts packages/chess/src/analysis/parts.test.ts packages/chess/src/analysis/game-analysis.ts packages/chess/src/index.ts
```

---

### Task 2: An analysis with gaps, and a viewer that reads one

`analyseGame` takes evaluations by ply with gaps. `GameAnalysis.moves` becomes `(MoveAnalysis | undefined)[]`, so the viewer and the graph change in the same commit (the workspace must typecheck).

**Files:**
- Modify: `packages/chess/src/analysis/game-analysis.ts`
- Test: `packages/chess/src/analysis/game-analysis.test.ts`
- Modify: `apps/web/src/app/games/[id]/eval-graph.tsx`
- Test: `apps/web/src/app/games/[id]/eval-graph.test.tsx`
- Modify: `apps/web/src/app/games/[id]/game-viewer.tsx`

- [ ] **Step 1: Write the failing chess tests.** In `game-analysis.test.ts`, inside `describe('analyseGame', ...)`, after `'analyses only what is evaluated so far and has no summary yet'`, add:

```ts
  it('analyses a move only when both its positions are evaluated', () => {
    const gaps = evaluations.map((e, ply) =>
      ply === 2 || ply === 5 ? undefined : e,
    );
    const analysis = analyseGame(FENS, gaps);
    expect(analysis.moves).toHaveLength(8);
    expect(analysis.moves[2]).toBeUndefined();
    expect(analysis.moves[3]).toEqual({
      score: { kind: 'cp', cp: 0 },
      label: null,
      best: null,
    });
    expect(analysis.moves[6]).toEqual({
      score: { kind: 'mate', moves: 1 },
      label: null,
      best: null,
    });
    expect(analysis.moves[7]?.score).toEqual({ kind: 'won', winner: 'white' });
    expect(analysis.summary).toBeNull();
  });

  it('has no summary while one position is missing, and the same analysis once none is', () => {
    const lastMissing = [...evaluations.slice(0, 7), undefined];
    expect(analyseGame(FENS, lastMissing).summary).toBeNull();
    const filled: (PositionEvaluation | undefined)[] = [...evaluations];
    expect(analyseGame(FENS, filled)).toEqual(analyseGame(FENS, evaluations));
  });
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/game-analysis.test.ts`
Expected: FAIL: typecheck of the call (`undefined` not assignable to `PositionEvaluation`) and `moves[2]` is not undefined.

- [ ] **Step 3: Implement.** In `game-analysis.ts`, change `GameAnalysis.moves`:

```ts
export interface GameAnalysis {
  /** By ply; undefined where the position is not evaluated yet. */
  readonly moves: readonly (MoveAnalysis | undefined)[];
  readonly summary: {
    readonly white: SideSummary;
    readonly black: SideSummary;
  } | null;
}
```

Replace `analyseGame` (and its comment) with:

```ts
/**
 * The analysis of a game from its positions (`fens`, the start first) and
 * the evaluations done so far, by ply, with gaps where a position is not
 * evaluated yet (R-290: parts finish in any order). A move is labelled once
 * both its positions are evaluated; the summary comes once every position
 * is.
 */
export function analyseGame(
  fens: readonly string[],
  evaluations: readonly (PositionEvaluation | undefined)[],
): GameAnalysis {
  if (evaluations.length > fens.length)
    throw new RangeError(
      `${String(evaluations.length)} evaluations for ${String(fens.length)} positions`,
    );
  // Array.from reads a hole as undefined, so a sparse array is a gap too.
  const moves = Array.from(evaluations, (here, ply) =>
    here === undefined
      ? undefined
      : moveAt(fens[ply - 1], evaluations[ply - 1], here),
  );
  const known = moves.filter((m): m is MoveAnalysis => m !== undefined);
  const complete = fens.length > 0 && known.length === fens.length;
  return { moves, summary: complete ? summaryOf(fens, known) : null };
}
```

`moveAt` and `summaryOf` stay as they are (`summaryOf` receives the complete, dense `known`).

- [ ] **Step 4: Run the chess tests**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis`
Expected: PASS.

- [ ] **Step 5: Write the failing graph tests.** In `eval-graph.test.tsx` add, inside `describe('EvalGraph', ...)`:

```ts
  it('draws one line per run of analysed positions, open where one is missing', () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[
            { kind: 'cp', cp: 20 },
            { kind: 'cp', cp: 30 },
            undefined,
            { kind: 'cp', cp: -40 },
            { kind: 'cp', cp: -50 },
          ]}
          total={5}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const lines = [...container.querySelectorAll('polyline')].map((l) =>
      (l.getAttribute('points') ?? '')
        .split(' ')
        .map((point) => Number(point.split(',')[0])),
    );
    expect(lines).toEqual([
      [0, 25],
      [75, 100],
    ]);
  });

  it('has no target for a position not analysed yet', () => {
    render(
      <NextIntlClientProvider locale="en" messages={MESSAGES}>
        <EvalGraph
          scores={[{ kind: 'cp', cp: 20 }, undefined, { kind: 'cp', cp: 0 }]}
          total={3}
          ply={0}
          onGoto={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('graph-ply-0')).toBeDefined();
    expect(screen.queryByTestId('graph-ply-1')).toBeNull();
    expect(screen.getByTestId('graph-ply-2')).toBeDefined();
  });
```

- [ ] **Step 6: Run them to see them fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/eval-graph.test.tsx'`
Expected: FAIL (typecheck: `undefined` in `scores`; one polyline through the gap).

- [ ] **Step 7: Implement the graph.** In `eval-graph.tsx`:

Add under `markerX`:

```ts
interface Point {
  readonly ply: number;
  readonly score: Score;
}

/** The analysed positions in runs of consecutive plies, each drawn as one line. */
function runsOf(scores: readonly (Score | undefined)[]): Point[][] {
  const runs: Point[][] = [];
  let current: Point[] = [];
  for (const [ply, score] of scores.entries()) {
    if (score !== undefined) {
      current.push({ ply, score });
      continue;
    }
    if (current.length > 0) runs.push(current);
    current = [];
  }
  if (current.length > 0) runs.push(current);
  return runs;
}
```

Change the component's comment sentence "Each analysed position is a column the Player can press to go there." to "Each analysed position is a column the Player can press to go there; a position not analysed yet leaves a gap (R-290: parts finish in any order)." Change the `scores` prop type to `readonly (Score | undefined)[]`. Replace the `points` constant and the single `<polyline>` with:

```tsx
      {runsOf(scores).map((run, index) => (
        <polyline
          key={index}
          points={run
            .map((p) => `${String(p.ply * step)},${String(y(p.score))}`)
            .join(' ')}
          fill="none"
          className="stroke-fg"
          strokeWidth={0.6}
        />
      ))}
```

(placed where the `<polyline>` was), and replace `<Columns count={scores.length} step={step} onGoto={onGoto} />` with:

```tsx
      <Columns
        plies={scores.flatMap((s, i) => (s === undefined ? [] : [i]))}
        step={step}
        onGoto={onGoto}
      />
```

Replace `Columns` with:

```tsx
/** One transparent column per analysed position, pressed to go there. */
function Columns({
  plies,
  step,
  onGoto,
}: {
  readonly plies: readonly number[];
  readonly step: number;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  return (
    <>
      {plies.map((ply) => (
        <rect
          key={ply}
          data-testid={`graph-ply-${String(ply)}`}
          x={ply * step - step / 2}
          y={0}
          width={step}
          height={HEIGHT}
          fill="transparent"
          onClick={() => {
            onGoto(ply);
          }}
        />
      ))}
    </>
  );
}
```

- [ ] **Step 8: The viewer reads gaps.** In `game-viewer.tsx` replace `ViewerAnalysis` and `useViewerAnalysis` with:

```tsx
interface ViewerAnalysis {
  readonly run: RunState;
  readonly start: () => void;
  readonly stop: () => void;
  readonly analysis: GameAnalysis;
  /** Positions evaluated so far, the start included; a gap is not counted. */
  readonly evaluated: number;
  readonly scores: readonly (Score | undefined)[];
  readonly marks: readonly (MoveMark | undefined)[];
}

/** The game's analysis run (R-286) and what it says so far, per move. */
function useViewerAnalysis(
  positions: readonly GamePosition[],
  openEngine: () => Engine,
): ViewerAnalysis {
  const fens = useMemo(() => positions.map((p) => p.fen), [positions]);
  const { state, start, stop } = useGameAnalysis(fens, openEngine);
  const analysis = useMemo(
    () => analyseGame(fens, state.evaluations),
    [fens, state.evaluations],
  );
  const scores = useMemo(() => analysis.moves.map((m) => m?.score), [analysis]);
  const evaluated = scores.filter((s) => s !== undefined).length;
  const marks = useMemo(
    () =>
      analysis.moves.map((m, i) =>
        i === 0 || m === undefined
          ? undefined
          : { score: m.score, label: m.label },
      ),
    [analysis],
  );
  return { run: state, start, stop, analysis, evaluated, scores, marks };
}
```

In `SidePanel` change `const { run, analysis, scores } = viewer;` to `const { run, analysis, scores, evaluated } = viewer;`, `{scores.length > 1 && (` to `{evaluated > 1 && (`, and `evaluated={run.evaluations.length}` to `evaluated={evaluated}`. In `GameViewer`'s `<AnalysisControl ...>` change `evaluated={run.evaluations.length}` to `evaluated={viewer.evaluated}`.

- [ ] **Step 9: Run the web tests of the game page**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]'`
Expected: PASS (the slice 1 viewer tests are unchanged: their runs have no gaps).

- [ ] **Step 10: Commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/chess exec vitest run src/analysis && (cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]') && git add packages/chess/src/analysis/game-analysis.ts packages/chess/src/analysis/game-analysis.test.ts 'apps/web/src/app/games/[id]/eval-graph.tsx' 'apps/web/src/app/games/[id]/eval-graph.test.tsx' 'apps/web/src/app/games/[id]/game-viewer.tsx' && git commit -m "feat: an analysis with gaps, its graph open where a position is missing (#473, R-290)" -- packages/chess/src/analysis/game-analysis.ts packages/chess/src/analysis/game-analysis.test.ts 'apps/web/src/app/games/[id]/eval-graph.tsx' 'apps/web/src/app/games/[id]/eval-graph.test.tsx' 'apps/web/src/app/games/[id]/game-viewer.tsx'
```

---

### Task 3: The rule a saved analysis must meet

The server's check (R-291) is a chess rule over positions, so it lives in `packages/chess` and returns a `Result` (`ok`/`refuse` from `../result`, as `pgn/limits.ts` does). Its zod shape carries zod's own messages, as `repertoire/schema.ts`'s schemas do: the web edge maps a failed parse to its catalogue key `analysis.malformed`.

**Files:**
- Create: `packages/chess/src/analysis/saved-analysis.ts`
- Test: `packages/chess/src/analysis/saved-analysis.test.ts`
- Modify: `packages/chess/src/index.ts`

- [ ] **Step 1: Write the failing test** (`packages/chess/src/analysis/saved-analysis.test.ts`)

```ts
import { describe, expect, it } from 'vitest';
import { gamePositions } from '../pgn/game-positions';
import type { PositionEvaluation } from './game-analysis';
import {
  BEST_LINE_MAX,
  checkSavedAnalysis,
  positionEvaluationsSchema,
} from './saved-analysis';

// 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#: eight positions, the last mate.
const FENS = gamePositions([
  'e4',
  'e5',
  'Qh5',
  'Nc6',
  'Bc4',
  'Nf6',
  'Qxf7#',
]).map((p) => p.fen);

const cp = (value: number, best: string[]): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});

/** What a browser sends for the game: every best line legal. */
const ANALYSIS: readonly PositionEvaluation[] = [
  cp(20, ['e2e4']),
  cp(30, ['e7e5']),
  cp(25, ['d1h5']),
  cp(0, ['b8c6']),
  cp(10, ['f1c4']),
  cp(10, ['g7g6', 'h5f3']),
  { score: { kind: 'mate', moves: 1 }, best: ['h5f7'] },
  { score: { kind: 'won', winner: 'white' }, best: [] },
];

/** ANALYSIS with the evaluation at `ply` replaced. */
const withAt = (
  ply: number,
  evaluation: PositionEvaluation,
): PositionEvaluation[] => ANALYSIS.map((e, i) => (i === ply ? evaluation : e));

const reasonOf = (
  evaluations: readonly PositionEvaluation[],
  fens: readonly string[] = FENS,
): unknown => {
  const result = checkSavedAnalysis(fens, evaluations);
  return result.ok ? 'ok' : result.refusal;
};

/** The knight's tour g1-f3-g1 for both sides, `moves` long. */
const shuffle = (moves: number): string[] =>
  Array.from(
    { length: moves },
    (_, i) => ['g1f3', 'g8f6', 'f3g1', 'f6g8'][i % 4] ?? '',
  );

describe('checkSavedAnalysis (R-291)', () => {
  it('accepts one well-formed evaluation per position', () => {
    expect(checkSavedAnalysis(FENS, ANALYSIS)).toEqual({
      ok: true,
      value: ANALYSIS,
    });
  });

  it('refuses fewer or more evaluations than positions', () => {
    expect(reasonOf(ANALYSIS.slice(0, 7))).toEqual({
      reason: 'analysis.wrongCount',
    });
    expect(reasonOf([...ANALYSIS, cp(0, [])])).toEqual({
      reason: 'analysis.wrongCount',
    });
    expect(reasonOf([], [])).toEqual({ reason: 'analysis.wrongCount' });
  });

  it('keeps centipawns within 100,000 either way, whole', () => {
    expect(reasonOf(withAt(0, cp(100_000, ['e2e4'])))).toBe('ok');
    expect(reasonOf(withAt(0, cp(-100_000, ['e2e4'])))).toBe('ok');
    for (const value of [100_001, -100_001, 1.5])
      expect(reasonOf(withAt(0, cp(value, ['e2e4'])))).toEqual({
        reason: 'analysis.scoreOutOfRange',
        ply: 0,
      });
  });

  it('keeps a mate within 1 to 500 moves either way', () => {
    const mate = (moves: number): PositionEvaluation => ({
      score: { kind: 'mate', moves },
      best: ['h5f7'],
    });
    expect(reasonOf(withAt(6, mate(500)))).toBe('ok');
    expect(reasonOf(withAt(6, mate(-500)))).toBe('ok');
    for (const moves of [0, 501, -501, 2.5])
      expect(reasonOf(withAt(6, mate(moves)))).toEqual({
        reason: 'analysis.scoreOutOfRange',
        ply: 6,
      });
  });

  it('allows won only on a checkmate, for the side that mated', () => {
    expect(
      reasonOf(withAt(3, { score: { kind: 'won', winner: 'white' }, best: ['b8c6'] })),
    ).toEqual({ reason: 'analysis.wonNotCheckmate', ply: 3 });
    expect(
      reasonOf(withAt(7, { score: { kind: 'won', winner: 'black' }, best: [] })),
    ).toEqual({ reason: 'analysis.wonNotCheckmate', ply: 7 });
  });

  it(`keeps a best line to ${String(BEST_LINE_MAX)} legal moves`, () => {
    expect(reasonOf(withAt(0, cp(0, shuffle(BEST_LINE_MAX))))).toBe('ok');
    expect(reasonOf(withAt(0, cp(0, shuffle(BEST_LINE_MAX + 1))))).toEqual({
      reason: 'analysis.bestTooLong',
      ply: 0,
    });
  });

  it('refuses a best line with a move that is malformed or not legal in turn', () => {
    for (const best of [['e2e5'], ['zz'], ['e2e4', 'e2e4'], ['e2e4', 'e7e5x']])
      expect(reasonOf(withAt(0, cp(0, best)))).toEqual({
        reason: 'analysis.bestIllegal',
        ply: 0,
      });
    expect(reasonOf(withAt(7, { score: { kind: 'won', winner: 'white' }, best: ['a7a6'] }))).toEqual({
      reason: 'analysis.bestIllegal',
      ply: 7,
    });
  });

  it('allows an empty best line only where the game is over on the board', () => {
    expect(reasonOf(withAt(0, cp(20, [])))).toEqual({
      reason: 'analysis.bestMissing',
      ply: 0,
    });
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const bareKings = '8/8/4k3/8/8/4K3/8/8 w - - 0 1';
    expect(reasonOf([cp(0, [])], [stalemate])).toBe('ok');
    expect(reasonOf([cp(0, [])], [bareKings])).toBe('ok');
  });

  it('names the first evaluation it refuses', () => {
    const twice = withAt(2, cp(25, []));
    twice[4] = cp(200_000, ['f1c4']);
    expect(reasonOf(twice)).toEqual({ reason: 'analysis.bestMissing', ply: 2 });
  });
});

describe('positionEvaluationsSchema', () => {
  it('reads what a browser sends', () => {
    expect(positionEvaluationsSchema.parse(ANALYSIS)).toEqual(ANALYSIS);
  });

  it.each([
    ['not a list', { score: { kind: 'cp', cp: 0 }, best: [] }],
    ['a score of no kind', [{ score: { kind: 'eval', cp: 0 }, best: [] }]],
    ['centipawns as text', [{ score: { kind: 'cp', cp: '20' }, best: [] }]],
    ['a broken winner', [{ score: { kind: 'won', winner: 'draw' }, best: [] }]],
    ['a field too many', [{ score: { kind: 'cp', cp: 0 }, best: [], depth: 18 }]],
    ['a best line of numbers', [{ score: { kind: 'cp', cp: 0 }, best: [1] }]],
  ])('refuses %s', (_, input) => {
    expect(positionEvaluationsSchema.safeParse(input).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/saved-analysis.test.ts`
Expected: FAIL, cannot resolve `./saved-analysis`.

- [ ] **Step 3: Implement** (`packages/chess/src/analysis/saved-analysis.ts`)

```ts
/**
 * The rule a finished analysis meets before the server saves it (R-291):
 * well formed for its game, not re-computed. The server never runs the
 * engine; this only keeps out what no engine run could have produced.
 */
import { z } from 'zod';
import { ok, refuse, type Result } from '../result';
import { terminalScore, type PositionEvaluation } from './game-analysis';
import type { Score } from './score';
import { uciLineToSan } from './uci-line';

/** The longest best line kept per position, in moves (half-moves). */
export const BEST_LINE_MAX = 40;

/** Far past any engine's centipawns (Stockfish's mate value is 32,000). */
const CP_MAX = 100_000;
const MATE_MAX = 500;

/**
 * A score as a request or a stored row carries it. Its issues carry zod's
 * own messages: the edge that reads it answers with its catalogue key.
 */
const scoreSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cp'), cp: z.number().int() }),
  z.strictObject({ kind: z.literal('mate'), moves: z.number().int() }),
  z.strictObject({
    kind: z.literal('won'),
    winner: z.enum(['white', 'black']),
  }),
]);

/** A game's evaluations by ply, as a request or a stored row carries them. */
export const positionEvaluationsSchema = z.array(
  z.strictObject({ score: scoreSchema, best: z.array(z.string()) }),
);

type Reason =
  | 'analysis.wrongCount'
  | 'analysis.scoreOutOfRange'
  | 'analysis.wonNotCheckmate'
  | 'analysis.bestTooLong'
  | 'analysis.bestIllegal'
  | 'analysis.bestMissing';

/** Why an analysis is not saved: a catalogue key, and the ply it is about. */
export interface SavedAnalysisRefusal {
  readonly reason: Reason;
  /** The first ply refused; absent when the count is wrong. */
  readonly ply?: number;
}

const within = (value: number, max: number): boolean =>
  Number.isInteger(value) && Math.abs(value) <= max;

/** Centipawns and mates within bounds; won only on the mating side's checkmate. */
function scoreRefusal(fen: string, score: Score): Reason | null {
  if (score.kind === 'cp')
    return within(score.cp, CP_MAX) ? null : 'analysis.scoreOutOfRange';
  if (score.kind === 'mate')
    return score.moves !== 0 && within(score.moves, MATE_MAX)
      ? null
      : 'analysis.scoreOutOfRange';
  const over = terminalScore(fen);
  return over?.kind === 'won' && over.winner === score.winner
    ? null
    : 'analysis.wonNotCheckmate';
}

/**
 * At most BEST_LINE_MAX moves, each legal in turn; empty only where the
 * game is over on the board (no legal move, or bare material), which the
 * browser scores without the engine.
 */
function bestRefusal(fen: string, best: readonly string[]): Reason | null {
  if (best.length > BEST_LINE_MAX) return 'analysis.bestTooLong';
  if (best.length === 0)
    return terminalScore(fen) === null ? 'analysis.bestMissing' : null;
  return uciLineToSan(fen, best).length === best.length
    ? null
    : 'analysis.bestIllegal';
}

function evaluationRefusal(
  fen: string | undefined,
  evaluation: PositionEvaluation,
): Reason | null {
  if (fen === undefined) return 'analysis.wrongCount';
  return (
    scoreRefusal(fen, evaluation.score) ?? bestRefusal(fen, evaluation.best)
  );
}

/**
 * Whether `evaluations` is a well-formed analysis of the game whose
 * positions are `fens` (the start first): exactly one per position, each
 * score within bounds and each best line legal. Refuses at the first
 * evaluation that is not.
 */
export function checkSavedAnalysis(
  fens: readonly string[],
  evaluations: readonly PositionEvaluation[],
): Result<readonly PositionEvaluation[], SavedAnalysisRefusal> {
  if (fens.length === 0 || evaluations.length !== fens.length)
    return refuse('analysis.wrongCount');
  for (const [ply, evaluation] of evaluations.entries()) {
    const reason = evaluationRefusal(fens[ply], evaluation);
    if (reason !== null) return refuse(reason, { ply });
  }
  return ok(evaluations);
}
```

- [ ] **Step 4: Export** in `packages/chess/src/index.ts`, after the `./analysis/parts` line:

```ts
export {
  BEST_LINE_MAX,
  checkSavedAnalysis,
  positionEvaluationsSchema,
  type SavedAnalysisRefusal,
} from './analysis/saved-analysis';
```

- [ ] **Step 5: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/saved-analysis.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/chess exec vitest run src/analysis && git add packages/chess/src/analysis/saved-analysis.ts packages/chess/src/analysis/saved-analysis.test.ts packages/chess/src/index.ts && git commit -m "feat(chess): the rule a saved analysis meets, refusals as values (#473, R-291)" -- packages/chess/src/analysis/saved-analysis.ts packages/chess/src/analysis/saved-analysis.test.ts packages/chess/src/index.ts
```

---

### Task 4: The `game_analyses` table and its migration

**Files:**
- Create: `packages/db/src/schema/game-analyses.ts`
- Modify: `packages/db/src/schema/index.ts`
- Create (generated): `packages/db/migrations/0030_<name>.sql`, `packages/db/migrations/meta/0030_snapshot.json`; modified: `packages/db/migrations/meta/_journal.json`

- [ ] **Step 1: The table** (`packages/db/src/schema/game-analyses.ts`)

```ts
// A game's saved analysis (#473; R-289, R-291): one per Imported game,
// written once when the Player's browser finishes it. It goes with its
// game, and so with the account (imported_games cascades from accounts).
// Coach visibility is not decided (R-289): no coach query reads it.
import type { PositionEvaluation } from '@mychess/chess';
import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { at } from '../schema-columns';
import { importedGames } from './imported-games';

export const gameAnalyses = pgTable(
  'game_analyses',
  {
    gameId: uuid('game_id')
      .primaryKey()
      .references(() => importedGames.id, { onDelete: 'cascade' }),
    /** The engine that ran it, such as `stockfish-19.0.1-lite`. */
    engine: text('engine').notNull(),
    /** Nodes per position (ENGINE_NODES_PER_POSITION at the time). */
    nodes: integer('nodes').notNull(),
    /** Parts the positions were split into (ENGINE_PARTS at the time). */
    parts: integer('parts').notNull(),
    /** One `{ score, best }` per position, by ply, the start first. */
    evaluations: jsonb('evaluations')
      .$type<readonly PositionEvaluation[]>()
      .notNull(),
    createdAt: at('created_at').notNull(),
  },
  (t) => [
    check('game_analyses_nodes_check', sql`${t.nodes} > 0`),
    check('game_analyses_parts_check', sql`${t.parts} > 0`),
    check(
      'game_analyses_evaluations_check',
      sql`jsonb_typeof(${t.evaluations}) = 'array'`,
    ),
  ],
);
```

- [ ] **Step 2: Export it** in `packages/db/src/schema/index.ts`, after `export * from './coaching';`:

```ts
export * from './game-analyses';
```

(drizzle-kit reads `./src/schema/index.ts`, `drizzle.config.ts`.)

- [ ] **Step 3: Generate the migration**

Run: `pnpm --filter @mychess/db db:generate`
Expected: drizzle-kit prints `[✓] Your SQL migration file ➜ migrations/0030_<two words>.sql`, and `migrations/meta/_journal.json` gains entry 30 with `migrations/meta/0030_snapshot.json`.

- [ ] **Step 4: Review the SQL.** Open the new `.sql`. It must be exactly one `CREATE TABLE` and one foreign key, equivalent to:

```sql
CREATE TABLE "game_analyses" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"engine" text NOT NULL,
	"nodes" integer NOT NULL,
	"parts" integer NOT NULL,
	"evaluations" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_analyses_nodes_check" CHECK ("game_analyses"."nodes" > 0),
	CONSTRAINT "game_analyses_parts_check" CHECK ("game_analyses"."parts" > 0),
	CONSTRAINT "game_analyses_evaluations_check" CHECK (jsonb_typeof("game_analyses"."evaluations") = 'array')
);
--> statement-breakpoint
ALTER TABLE "game_analyses" ADD CONSTRAINT "game_analyses_game_id_imported_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."imported_games"("id") ON DELETE cascade ON UPDATE no action;
```

Check: no statement touches another table (a stray `ALTER` means the snapshot drifted: stop and tell the lead); `ON DELETE cascade` on the foreign key; no default on `created_at` (the repository passes `now`). Do not edit the generated file; if it is wrong, fix the schema and generate again after deleting the new `.sql`, its snapshot and its journal entry.

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @mychess/db typecheck`
Expected: no errors.

The table's tests come with its repository (Task 5); commit both together there.

---

### Task 5: Saving and reading an analysis (SECURITY: owner-only access)

**Files:**
- Create: `packages/db/src/game-analyses.ts`
- Test: `packages/db/test/game-analyses.test.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Write the failing test** (`packages/db/test/game-analyses.test.ts`)

```ts
import type { PositionEvaluation } from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  saveAnalysis,
  savedAnalysis,
  type AnalysisRecord,
} from '../src/game-analyses';
import { addImportedGames, listImportedGames } from '../src/imported-games';
import { accounts, importedGames } from '../src/schema';
import {
  deleteAccount,
  signedUpAccount,
  useTestDatabase,
} from '../src/testing';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-02T10:00:00Z');
const LATER = new Date('2026-12-02T11:00:00Z');

const EVALUATIONS: readonly PositionEvaluation[] = [
  { score: { kind: 'cp', cp: 20 }, best: ['e2e4'] },
  { score: { kind: 'cp', cp: 30 }, best: ['e7e5'] },
];

const RECORD: AnalysisRecord = {
  engine: 'stockfish-19.0.1-lite',
  nodes: 400_000,
  parts: 4,
  evaluations: EVALUATIONS,
};

const game = (n: number): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '*',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
  },
  fingerprint: `fp-${String(n)}`,
});

/** Stores one game for `playerId` and returns its id. */
async function storedGame(playerId: string, n = 1): Promise<string> {
  await addImportedGames(db, playerId, [game(n)], NOW);
  const { games } = await listImportedGames(
    db,
    playerId,
    { side: null, outcome: null },
    { offset: 0, limit: 10 },
  );
  const found = games.find((g) => g.black === `Opp ${String(n)}`);
  if (found === undefined) throw new Error('no game stored');
  return found.id;
}

async function analysisCount(): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    'select count(*)::int as n from game_analyses',
  );
  return rows[0]?.n ?? -1;
}

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db.insert(accounts).values({
      ...signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }),
    });
  }
});

describe('game analyses repository (R-289, R-291)', () => {
  it("saves an analysis of the owner's game and reads it back", async () => {
    const id = await storedGame('p1');
    expect(await saveAnalysis(db, 'p1', id, RECORD, NOW)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedAnalysis(db, 'p1', id)).toEqual({
      kind: 'saved',
      analysis: { ...RECORD, analysedAt: NOW },
    });
  });

  it("reads nothing for a game with no analysis, another player's game or a malformed id", async () => {
    const id = await storedGame('p1');
    expect(await savedAnalysis(db, 'p1', id)).toEqual({ kind: 'none' });
    await saveAnalysis(db, 'p1', id, RECORD, NOW);
    expect(await savedAnalysis(db, 'p2', id)).toEqual({ kind: 'none' });
    expect(await savedAnalysis(db, 'p1', 'not-a-uuid')).toEqual({
      kind: 'none',
    });
  });

  it('refuses a second save of the same game and keeps the first', async () => {
    const id = await storedGame('p1');
    await saveAnalysis(db, 'p1', id, RECORD, NOW);
    expect(
      await saveAnalysis(db, 'p1', id, { ...RECORD, nodes: 1 }, LATER),
    ).toEqual({ ok: false, refusal: { reason: 'analysis.alreadyAnalysed' } });
    expect(await savedAnalysis(db, 'p1', id)).toEqual({
      kind: 'saved',
      analysis: { ...RECORD, analysedAt: NOW },
    });
  });

  it("refuses to save for another player's game, a game not there or a malformed id", async () => {
    const id = await storedGame('p1');
    const missing = { ok: false, refusal: { reason: 'analysis.gameMissing' } };
    expect(await saveAnalysis(db, 'p2', id, RECORD, NOW)).toEqual(missing);
    expect(
      await saveAnalysis(
        db,
        'p1',
        '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4',
        RECORD,
        NOW,
      ),
    ).toEqual(missing);
    expect(await saveAnalysis(db, 'p1', 'nope', RECORD, NOW)).toEqual(missing);
    expect(await analysisCount()).toBe(0);
  });

  it('saves one of two saves that race, and refuses the other', async () => {
    const id = await storedGame('p1');
    const answers = await Promise.all([
      saveAnalysis(db, 'p1', id, RECORD, NOW),
      saveAnalysis(db, 'p1', id, RECORD, NOW),
    ]);
    expect(answers.map((a) => a.ok).toSorted()).toEqual([false, true]);
    expect(await analysisCount()).toBe(1);
  });

  it('reads a row that no longer parses as unreadable', async () => {
    const id = await storedGame('p1');
    await client.query(
      `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
       values ($1, 'stockfish-19.0.1-lite', 400000, 4, '[{"score":{"kind":"cp"}}]', now())`,
      [id],
    );
    expect(await savedAnalysis(db, 'p1', id)).toEqual({ kind: 'unreadable' });
  });

  it('goes with its game', async () => {
    const id = await storedGame('p1');
    await saveAnalysis(db, 'p1', id, RECORD, NOW);
    await db.delete(importedGames).where(eq(importedGames.id, id));
    expect(await analysisCount()).toBe(0);
  });

  it("goes with the account, keeping another player's", async () => {
    const mine = await storedGame('p1');
    const theirs = await storedGame('p2', 2);
    await saveAnalysis(db, 'p1', mine, RECORD, NOW);
    await saveAnalysis(db, 'p2', theirs, RECORD, NOW);
    await deleteAccount(db, 'p1');
    const { rows } = await client.query<{ game_id: string }>(
      'select game_id from game_analyses',
    );
    expect(rows).toEqual([{ game_id: theirs }]);
  });
});

describe('game_analyses schema', () => {
  it('refuses evaluations that are not a list', async () => {
    const id = await storedGame('p1');
    await expect(
      client.query(
        `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
         values ($1, 'e', 400000, 4, '{"score":1}', now())`,
        [id],
      ),
    ).rejects.toThrow(/game_analyses_evaluations_check/);
  });

  it('refuses an analysis of a game that is not there', async () => {
    await expect(
      client.query(
        `insert into game_analyses (game_id, engine, nodes, parts, evaluations, created_at)
         values ('0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4', 'e', 400000, 4, '[]', now())`,
      ),
    ).rejects.toThrow(/foreign key/);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/db exec vitest run test/game-analyses.test.ts`
Expected: FAIL, cannot resolve `../src/game-analyses`.

- [ ] **Step 3: Implement** (`packages/db/src/game-analyses.ts`)

```ts
/**
 * Saved game analyses (#473; R-289, R-291): one per Imported game, written
 * once when the Player's browser finishes it, read with the game. Every
 * function is scoped to `playerId`, the session account, never a value from
 * a form (CLAUDE.md, Q26); a malformed id names nothing (isUuid).
 */
import {
  ok,
  positionEvaluationsSchema,
  refuse,
  type PositionEvaluation,
  type Result,
} from '@mychess/chess';
import { and, eq, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import { isUuid } from './ids';
import { gameAnalyses, importedGames } from './schema';

export interface AnalysisRecord {
  /** The engine that ran it, such as `stockfish-19.0.1-lite`. */
  readonly engine: string;
  /** Nodes searched per position. */
  readonly nodes: number;
  /** Parts the positions were split into. */
  readonly parts: number;
  /** One per position, by ply, the start first. */
  readonly evaluations: readonly PositionEvaluation[];
}

interface SavedAnalysis extends AnalysisRecord {
  readonly analysedAt: Date;
}

/** A game's saved analysis: none, the analysis, or a row that no longer parses. */
export type SavedAnalysisRead =
  | { readonly kind: 'none' }
  | { readonly kind: 'saved'; readonly analysis: SavedAnalysis }
  | { readonly kind: 'unreadable' };

/** Why an analysis is not saved: a message-catalogue key. */
export interface AnalysisSaveRefusal {
  readonly reason: 'analysis.alreadyAnalysed' | 'analysis.gameMissing';
}

const NONE = { kind: 'none' } as const;
const GAME_MISSING = 'analysis.gameMissing';

/** A saved row as every read parses it (CLAUDE.md: parse at the edges). */
const savedRowSchema = z.object({
  engine: z.string(),
  nodes: z.number().int(),
  parts: z.number().int(),
  evaluations: positionEvaluationsSchema,
  analysedAt: z.date(),
});

const ownGame = (playerId: string, gameId: string): SQL | undefined =>
  and(
    eq(importedGames.playerAccountId, playerId),
    eq(importedGames.id, gameId),
  );

/** The saved analysis of the player's game `gameId`; none for anyone else's. */
export async function savedAnalysis(
  db: Executor,
  playerId: string,
  gameId: string,
): Promise<SavedAnalysisRead> {
  if (!isUuid(gameId)) return NONE;
  const [row] = await db
    .select({
      engine: gameAnalyses.engine,
      nodes: gameAnalyses.nodes,
      parts: gameAnalyses.parts,
      evaluations: gameAnalyses.evaluations,
      analysedAt: gameAnalyses.createdAt,
    })
    .from(gameAnalyses)
    .innerJoin(importedGames, eq(importedGames.id, gameAnalyses.gameId))
    .where(ownGame(playerId, gameId));
  if (row === undefined) return NONE;
  const parsed = savedRowSchema.safeParse(row);
  return parsed.success
    ? { kind: 'saved', analysis: parsed.data }
    : { kind: 'unreadable' };
}

/**
 * Saves the analysis of the player's game, once. The game's row is locked
 * first, so a delete of the game waits for it (or it finds no game), then
 * the insert does nothing when an analysis is already there: a second save,
 * racing or later, is refused and the first stays.
 */
export function saveAnalysis(
  db: Executor,
  playerId: string,
  gameId: string,
  record: AnalysisRecord,
  now: Date,
): Promise<Result<undefined, AnalysisSaveRefusal>> {
  if (!isUuid(gameId)) return Promise.resolve(refuse(GAME_MISSING));
  return db.transaction(
    async (tx): Promise<Result<undefined, AnalysisSaveRefusal>> => {
      const owned = await tx
        .select({ id: importedGames.id })
        .from(importedGames)
        .where(ownGame(playerId, gameId))
        .for('update');
      if (owned.length === 0) return refuse(GAME_MISSING);
      const inserted = await tx
        .insert(gameAnalyses)
        .values({ gameId, ...record, createdAt: now })
        .onConflictDoNothing()
        .returning({ gameId: gameAnalyses.gameId });
      return inserted.length > 0 ? ok() : refuse('analysis.alreadyAnalysed');
    },
  );
}
```

- [ ] **Step 4: Export** in `packages/db/src/index.ts`, after the `./imported-games` block:

```ts
export {
  saveAnalysis,
  savedAnalysis,
  type AnalysisSaveRefusal,
} from './game-analyses';
```

- [ ] **Step 5: Run it to see it pass**

Run: `pnpm --filter @mychess/db exec vitest run test/game-analyses.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 6: Commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/db exec vitest run test/game-analyses.test.ts test/imported-games.test.ts && git add packages/db/src/schema/game-analyses.ts packages/db/src/schema/index.ts packages/db/migrations packages/db/src/game-analyses.ts packages/db/src/index.ts packages/db/test/game-analyses.test.ts && git commit -m "feat(db): game_analyses, saved once per game, gone with the game and the account (#473, R-289, R-291)" -- packages/db/src/schema/game-analyses.ts packages/db/src/schema/index.ts packages/db/migrations packages/db/src/game-analyses.ts packages/db/src/index.ts packages/db/test/game-analyses.test.ts
```

---

### Task 6: The data export carries each game's analysis

**Files:**
- Modify: `packages/db/src/imported-games.ts` (`ExportedGameRow`, `exportedGameRowsSchema`, `exportedGameRows`)
- Modify: `packages/db/src/account-export.ts` (`AccountExport.games`, `exportedGames`)
- Test: `packages/db/test/accounts.test.ts`

- [ ] **Step 1: Write the failing test.** In `packages/db/test/accounts.test.ts`:

Change the import `import { addImportedGames } from '../src/imported-games';` to:

```ts
import { saveAnalysis } from '../src/game-analyses';
import { addImportedGames, listImportedGames } from '../src/imported-games';
```

In `"holds the requester's own games only, oldest first, never an id or a hash (#434)"` add `analysis: null,` after `addedAt: NOW.toISOString(),` in the expected game.

In `describe('exportAccount', ...)`, after `'lists the games oldest added first'`, add:

```ts
  it("carries each game's saved analysis, null for a game without one (R-291)", async () => {
    await seedAccount(db, 'a1', 'ruta@example.lt');
    await addImportedGames(db, 'a1', [storedGame(1)], NOW);
    await addImportedGames(db, 'a1', [storedGame(2)], T0);
    const { games } = await listImportedGames(
      db,
      'a1',
      { side: null, outcome: null },
      { offset: 0, limit: 5 },
    );
    const id = games.find((g) => g.black === 'Opp 1')?.id ?? '';
    const evaluations = [
      { score: { kind: 'cp', cp: 20 } as const, best: ['e2e4'] },
    ];
    await saveAnalysis(
      db,
      'a1',
      id,
      { engine: 'stockfish-19.0.1-lite', nodes: 400_000, parts: 4, evaluations },
      NOW,
    );
    const data = await exportAccount(db, 'a1', NOW);
    expect(data?.games.map((g) => g.analysis)).toEqual([
      null,
      {
        engine: 'stockfish-19.0.1-lite',
        nodes: 400_000,
        parts: 4,
        analysedAt: NOW.toISOString(),
        evaluations,
      },
    ]);
    expect(JSON.stringify(data?.games)).not.toMatch(/label|accuracy|gameId/);
  });
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/db exec vitest run test/accounts.test.ts`
Expected: FAIL (`analysis` is not in the export).

- [ ] **Step 3: Implement the rows.** In `packages/db/src/imported-games.ts`:

Change `import { importedGames } from './schema';` to `import { gameAnalyses, importedGames } from './schema';`.

Replace `exportedGameRowsSchema` with:

```ts
const exportedGameRowsSchema = z.array(
  z.object({
    ...gameFields,
    pgn: z.string(),
    engine: z.string().nullable(),
    nodes: z.number().int().nullable(),
    parts: z.number().int().nullable(),
    // As stored: the export hands the person their data, never refuses it.
    evaluations: z.json(),
    analysedAt: z.date().nullable(),
  }),
);

type ExportedGameColumns = z.infer<typeof exportedGameRowsSchema>[number];
```

Replace the `ExportedGameRow` interface and `exportedGameRows` with:

```ts
/** A game's saved analysis as the export holds it (R-291); labels and accuracy are derived. */
interface ExportedAnalysisRow {
  readonly engine: string;
  readonly nodes: number;
  readonly parts: number;
  readonly evaluations: unknown;
  readonly analysedAt: Date;
}

/** A stored game as the data export holds it: no id, no content hash. */
export interface ExportedGameRow {
  readonly source: GameSource;
  readonly white: string;
  readonly black: string;
  readonly result: GameResult;
  readonly playedOn: string | null;
  readonly event: string;
  readonly opening: string | null;
  readonly side: Side;
  readonly pgn: string;
  readonly createdAt: Date;
  /** Its saved analysis (R-291), or null. */
  readonly analysis: ExportedAnalysisRow | null;
}

/** The analysis columns of a left-joined row; null when the game has none. */
function exportedAnalysis(row: ExportedGameColumns): ExportedAnalysisRow | null {
  const { engine, nodes, parts, evaluations, analysedAt } = row;
  if (engine === null || nodes === null || parts === null || analysedAt === null)
    return null;
  return { engine, nodes, parts, evaluations, analysedAt };
}

/** All the player's games with their analyses, oldest added first, for the account export. */
export async function exportedGameRows(
  db: Executor,
  playerId: string,
): Promise<ExportedGameRow[]> {
  const rows = exportedGameRowsSchema.parse(
    await db
      .select({
        source: importedGames.source,
        white: importedGames.white,
        black: importedGames.black,
        result: importedGames.result,
        playedOn: importedGames.playedOn,
        event: importedGames.event,
        opening: importedGames.opening,
        side: importedGames.side,
        pgn: importedGames.pgn,
        createdAt: importedGames.createdAt,
        engine: gameAnalyses.engine,
        nodes: gameAnalyses.nodes,
        parts: gameAnalyses.parts,
        evaluations: gameAnalyses.evaluations,
        analysedAt: gameAnalyses.createdAt,
      })
      .from(importedGames)
      .leftJoin(gameAnalyses, eq(gameAnalyses.gameId, importedGames.id))
      .where(ownedBy(playerId))
      .orderBy(asc(importedGames.createdAt), asc(importedGames.id)),
  );
  // Field by field, so no analysis column lands on the game itself.
  return rows.map((row) => ({
    source: row.source,
    white: row.white,
    black: row.black,
    result: row.result,
    playedOn: row.playedOn,
    event: row.event,
    opening: row.opening,
    side: row.side,
    pgn: row.pgn,
    createdAt: row.createdAt,
    analysis: exportedAnalysis(row),
  }));
}
```

- [ ] **Step 4: Implement the export.** In `packages/db/src/account-export.ts`, in `AccountExport.games`, after `readonly addedAt: string;` add:

```ts
    /**
     * Its saved analysis (R-291): the engine, its budget and parts, and one
     * `{ score, best }` per position; labels and accuracy are derived, so
     * not exported. Null for a game not analysed.
     */
    readonly analysis: {
      readonly engine: string;
      readonly nodes: number;
      readonly parts: number;
      readonly analysedAt: string;
      readonly evaluations: unknown;
    } | null;
```

Replace `exportedGames` with:

```ts
/** The account's own games (#434) with their saved analyses (R-291), oldest added first. */
async function exportedGames(
  db: Executor,
  id: string,
): Promise<AccountExport['games']> {
  return (await exportedGameRows(db, id)).map(
    ({ createdAt, analysis, ...game }) => ({
      ...game,
      addedAt: createdAt.toISOString(),
      analysis:
        analysis === null
          ? null
          : {
              engine: analysis.engine,
              nodes: analysis.nodes,
              parts: analysis.parts,
              analysedAt: analysis.analysedAt.toISOString(),
              evaluations: analysis.evaluations,
            },
    }),
  );
}
```

- [ ] **Step 5: Run the db tests that read games**

Run: `pnpm --filter @mychess/db exec vitest run test/accounts.test.ts test/game-sync.test.ts test/imported-games.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/db exec vitest run test/accounts.test.ts test/game-sync.test.ts test/imported-games.test.ts test/game-analyses.test.ts && git add packages/db/src/imported-games.ts packages/db/src/account-export.ts packages/db/test/accounts.test.ts && git commit -m "feat(db): the data export carries each game's saved analysis (#473, R-291)" -- packages/db/src/imported-games.ts packages/db/src/account-export.ts packages/db/test/accounts.test.ts
```

---

### Task 7: The engine pool

**Files:**
- Modify: `apps/web/src/app/engine/stockfish-engine.ts` (`ENGINE_FILES.wasm`, `ENGINE_ID`)
- Create: `apps/web/src/app/engine/engine-pool.ts`
- Test: `apps/web/src/app/engine/engine-pool.test.ts`

- [ ] **Step 1: Write the failing test** (`apps/web/src/app/engine/engine-pool.test.ts`)

```ts
import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  gamePositions,
  type PositionEvaluation,
} from '@mychess/chess';
import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvaluation } from './engine';
import { runParts, type PartsRequest } from './engine-pool';

// Eight positions: four parts of two (R-290).
const FENS = gamePositions(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']).map(
  (p) => p.fen,
);
const CP: EngineEvaluation = { score: { kind: 'cp', cp: 10 }, pv: ['g1f3'] };

interface TestEngine extends Engine {
  readonly asked: string[];
  readonly budgets: number[];
  readonly disposed: () => boolean;
  /** Answers the oldest open question; `fail` rejects it. */
  readonly answer: () => void;
  readonly fail: () => void;
}

/**
 * An engine whose answers wait for `answer`, or come at once when
 * `instant`; dispose rejects what is open, as the real one does.
 */
function testEngine(instant = false, reply: EngineEvaluation = CP): TestEngine {
  const asked: string[] = [];
  const budgets: number[] = [];
  const open: {
    resolve: (evaluation: EngineEvaluation) => void;
    reject: (reason: Error) => void;
  }[] = [];
  let disposed = false;
  return {
    asked,
    budgets,
    disposed: () => disposed,
    answer: () => {
      open.shift()?.resolve(reply);
    },
    fail: () => {
      open.shift()?.reject(new Error('engine failed'));
    },
    evaluate: (fen, nodes) => {
      asked.push(fen);
      budgets.push(nodes);
      if (instant) return Promise.resolve(reply);
      return new Promise((resolve, reject) => {
        open.push({ resolve, reject });
      });
    },
    dispose: () => {
      disposed = true;
      for (const pending of open.splice(0))
        pending.reject(new Error('engine disposed'));
    },
  };
}

/** Opens engines made by `make`, keeping each in order. */
function opener(make: () => TestEngine = () => testEngine(true)): {
  readonly open: () => Engine;
  readonly opened: TestEngine[];
} {
  const opened: TestEngine[] = [];
  return {
    opened,
    open: () => {
      const engine = make();
      opened.push(engine);
      return engine;
    },
  };
}

interface Reported {
  readonly ply: number;
  readonly evaluation: PositionEvaluation;
}

function requestFor(
  open: () => Engine,
  { fens = FENS, evaluated = () => false }: {
    fens?: readonly string[];
    evaluated?: (ply: number) => boolean;
  } = {},
): { readonly request: PartsRequest; readonly reported: Reported[] } {
  const reported: Reported[] = [];
  return {
    reported,
    request: {
      fens,
      open,
      evaluated,
      onEvaluation: (ply, evaluation) => {
        reported.push({ ply, evaluation });
      },
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('runParts (R-290)', () => {
  it('opens one engine per part and starts the four parts at once', () => {
    const { open, opened } = opener(() => testEngine());
    runParts(requestFor(open).request);
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[0]],
      [FENS[2]],
      [FENS[4]],
      [FENS[6]],
    ]);
  });

  it('walks each part forward at the fixed budget, reports every ply and releases the engines', async () => {
    const { open, opened } = opener();
    const { request, reported } = requestFor(open);
    await runParts(request).done;
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[0], FENS[1]],
      [FENS[2], FENS[3]],
      [FENS[4], FENS[5]],
      [FENS[6], FENS[7]],
    ]);
    expect(opened.flatMap((e) => e.budgets)).toEqual(
      Array.from({ length: 8 }, () => ENGINE_NODES_PER_POSITION),
    );
    expect(reported.map((r) => r.ply).toSorted((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(reported[0]?.evaluation).toEqual({ score: CP.score, best: CP.pv });
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('reports each evaluation with its ply as it comes, whichever part is first', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    runParts(request);
    opened[3]?.answer();
    await flush();
    opened[0]?.answer();
    await flush();
    expect(reported.map((r) => r.ply)).toEqual([6, 0]);
  });

  it(`keeps the first ${String(BEST_LINE_MAX)} moves of a longer line`, async () => {
    const long = Array.from({ length: 60 }, (_, i) =>
      i % 2 === 0 ? 'g1f3' : 'g8f6',
    );
    const { open } = opener(() =>
      testEngine(true, { score: CP.score, pv: long }),
    );
    const { request, reported } = requestFor(open);
    await runParts(request).done;
    expect(reported[0]?.evaluation.best).toEqual(long.slice(0, BEST_LINE_MAX));
  });

  it('scores a position the game ends in without the engine', async () => {
    const mate = gamePositions(['f3', 'e5', 'g4', 'Qh4#']).map((p) => p.fen);
    const { open, opened } = opener();
    const { request, reported } = requestFor(open, { fens: mate });
    await runParts(request).done;
    expect(opened.flatMap((e) => e.asked)).not.toContain(mate[4]);
    expect(reported.find((r) => r.ply === 4)?.evaluation).toEqual({
      score: { kind: 'won', winner: 'black' },
      best: [],
    });
  });

  it('on Stop disposes every engine, reports nothing more and settles', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    run.stop();
    await expect(run.done).resolves.toBeUndefined();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('resumes each part at its first missing ply; a finished part opens no engine', async () => {
    const known = new Set([0, 2, 3, 4]);
    const { open, opened } = opener();
    const { request } = requestFor(open, {
      evaluated: (ply) => known.has(ply),
    });
    await runParts(request).done;
    expect(opened.map((e) => e.asked)).toEqual([
      [FENS[1]],
      [FENS[5]],
      [FENS[6], FENS[7]],
    ]);
  });

  it('fails when one part fails, stopping the others, which report nothing more', async () => {
    const { open, opened } = opener(() => testEngine());
    const { request, reported } = requestFor(open);
    const run = runParts(request);
    opened[1]?.fail();
    await expect(run.done).rejects.toThrow('engine failed');
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(reported).toEqual([]);
  });

  it('opens no engine when every position is evaluated', async () => {
    const open = vi.fn<() => Engine>();
    await runParts(requestFor(open, { evaluated: () => true }).request).done;
    expect(open).not.toHaveBeenCalled();
  });

  it('throws, leaving no engine open, when one cannot be opened', () => {
    const first = testEngine();
    let opened = 0;
    const open = (): Engine => {
      opened += 1;
      if (opened === 1) return first;
      throw new Error('no Worker');
    };
    expect(() => runParts(requestFor(open).request)).toThrow('no Worker');
    expect(first.disposed()).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts src/app/engine/engine-pool.test.ts`
Expected: FAIL, cannot resolve `./engine-pool`.

- [ ] **Step 3: Engine files and id.** In `apps/web/src/app/engine/stockfish-engine.ts` replace the `ENGINE_FILES` block with:

```ts
/** The engine files: the worker script, its WebAssembly, its licence and its source note. */
export const ENGINE_FILES = {
  worker: `${ENGINE_DIR}/stockfish-19-lite-single.js`,
  wasm: `${ENGINE_DIR}/stockfish-19-lite-single.wasm`,
  licence: `${ENGINE_DIR}/Copying.txt`,
  source: `${ENGINE_DIR}/SOURCE.md`,
} as const;

/** The engine as a saved analysis names it (#473): this vendored build, lite. */
export const ENGINE_ID = 'stockfish-19.0.1-lite';
```

- [ ] **Step 4: Implement the pool** (`apps/web/src/app/engine/engine-pool.ts`)

```ts
import {
  BEST_LINE_MAX,
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  splitIntoParts,
  terminalScore,
  type PositionEvaluation,
} from '@mychess/chess';
import type { Engine } from './engine';

export interface PartsRequest {
  /** The game's positions, the start first. */
  readonly fens: readonly string[];
  /** Whether a ply is evaluated already: each part starts at its first one that is not. */
  readonly evaluated: (ply: number) => boolean;
  /** Opens one engine; throws where this browser cannot run one. */
  readonly open: () => Engine;
  /** Each evaluation as it comes, with its ply; never after Stop or a failure. */
  readonly onEvaluation: (ply: number, evaluation: PositionEvaluation) => void;
}

export interface PartsRun {
  /** Settles once every part is walked, or on Stop; rejects when a part's engine fails. */
  readonly done: Promise<void>;
  /** Disposes every engine: nothing is reported after it. */
  readonly stop: () => void;
}

interface Position {
  readonly ply: number;
  readonly fen: string;
}

interface Part {
  readonly engine: Engine;
  readonly positions: readonly Position[];
}

/** Each part's positions still to evaluate: from its first missing ply to its end. */
function positionsToRun(
  fens: readonly string[],
  evaluated: (ply: number) => boolean,
): Position[][] {
  return splitIntoParts(fens.length, ENGINE_PARTS)
    .map(({ start, end }) => {
      const part = fens
        .slice(start, end)
        .map((fen, i) => ({ ply: start + i, fen }));
      const first = part.findIndex(({ ply }) => !evaluated(ply));
      return first === -1 ? [] : part.slice(first);
    })
    .filter((part) => part.length > 0);
}

/** A position the game ends in is scored without the engine (slice 1). */
async function evaluatePosition(
  engine: Engine,
  fen: string,
): Promise<PositionEvaluation> {
  const over = terminalScore(fen);
  if (over !== null) return { score: over, best: [] };
  const { score, pv } = await engine.evaluate(fen, ENGINE_NODES_PER_POSITION);
  return { score, best: pv.slice(0, BEST_LINE_MAX) };
}

/** One engine per part, or none: an engine that cannot open closes the others. */
function openParts(
  open: () => Engine,
  plan: readonly (readonly Position[])[],
): Part[] {
  const parts: Part[] = [];
  try {
    for (const positions of plan) parts.push({ engine: open(), positions });
  } catch (error) {
    for (const part of parts) part.engine.dispose();
    throw error; // the caller says this browser cannot analyse
  }
  return parts;
}

/**
 * Runs a game's positions through engines side by side (R-290): one engine
 * per fixed part (splitIntoParts, ENGINE_PARTS), each walking its part
 * forward at ENGINE_NODES_PER_POSITION. Every part has a new worker, so it
 * starts from an empty hash: an uninterrupted run is the same on every
 * device. Continue resumes each part at its first missing ply with a new
 * worker, so the rest of that part is searched from a fresh hash and can
 * differ from an uninterrupted run (the accepted trade-off, #473). A part's
 * failure fails the run and stops the other parts.
 */
export function runParts(request: PartsRequest): PartsRun {
  const { fens, onEvaluation } = request;
  const parts = openParts(
    request.open,
    positionsToRun(fens, request.evaluated),
  );
  let ended = false;
  let stopped = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    for (const part of parts) part.engine.dispose();
  };
  async function walk({ engine, positions }: Part): Promise<void> {
    for (const { ply, fen } of positions) {
      const evaluation = await evaluatePosition(engine, fen);
      if (ended) return;
      onEvaluation(ply, evaluation);
    }
  }
  const done = Promise.all(parts.map(walk)).then(end, (error: unknown) => {
    const byStop = stopped;
    end();
    if (!byStop) throw error;
  });
  return {
    done,
    stop: () => {
      stopped = true;
      end();
    },
  };
}
```

- [ ] **Step 5: Run it to see it pass**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts src/app/engine`
Expected: PASS (the pool's 10 tests; the slice 1 engine tests unchanged).

- [ ] **Step 6: Commit** (lead):

```bash
node quality/gate.mjs check --static && (cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/engine) && git add apps/web/src/app/engine && git commit -m "feat(web): four engines in parallel on fixed parts of the game (#473, R-290)" -- apps/web/src/app/engine
```

---

### Task 8: The run keeps evaluations by ply; the hook runs the pool

**Files:**
- Modify: `apps/web/src/app/games/[id]/analysis-run.ts`
- Test: `apps/web/src/app/games/[id]/analysis-run.test.ts` (rewrite)
- Modify: `apps/web/src/app/games/[id]/use-game-analysis.ts` (rewrite)
- Test: `apps/web/src/app/games/[id]/use-game-analysis.test.tsx` (rewrite)

- [ ] **Step 1: Write the failing reducer test.** Replace `analysis-run.test.ts` with:

```ts
import { describe, expect, it } from 'vitest';
import {
  analysedRun,
  completeEvaluations,
  IDLE,
  runReducer,
  type RunState,
} from './analysis-run';

const EVAL = { score: { kind: 'cp', cp: 10 } as const, best: ['e2e4'] };
const OTHER = { score: { kind: 'cp', cp: -5 } as const, best: ['e7e5'] };

const running = (): RunState => runReducer(IDLE, { type: 'start' });
const evaluated = (state: RunState, ply: number, evaluation = EVAL): RunState =>
  runReducer(state, { type: 'evaluated', ply, evaluation });

describe('runReducer', () => {
  it('starts, collects evaluations and ends done', () => {
    const state = runReducer(evaluated(running(), 0), { type: 'finished' });
    expect(state).toEqual({ status: 'done', evaluations: [EVAL] });
  });

  it('keeps evaluations by ply, in the order they come, with gaps (R-290)', () => {
    const state = evaluated(evaluated(running(), 2), 0, OTHER);
    expect(state.evaluations).toEqual([OTHER, undefined, EVAL]);
    expect(1 in state.evaluations).toBe(true);
  });

  it('accepts an evaluation only for a ply still empty', () => {
    const state = evaluated(running(), 1);
    expect(evaluated(state, 1, OTHER)).toBe(state);
    expect(evaluated(state, -1)).toBe(state);
    expect(evaluated(state, 0.5)).toBe(state);
  });

  it('keeps what is done when stopped, and continues from there', () => {
    let state = runReducer(evaluated(running(), 0), { type: 'stop' });
    expect(state).toEqual({ status: 'stopped', evaluations: [EVAL] });
    state = runReducer(state, { type: 'start' });
    expect(state).toEqual({ status: 'running', evaluations: [EVAL] });
  });

  it('ignores an evaluation that arrives after a stop', () => {
    const stopped = runReducer(running(), { type: 'stop' });
    expect(evaluated(stopped, 0)).toBe(stopped);
  });

  it('fails keeping what is done; unsupported keeps nothing', () => {
    const state = evaluated(running(), 0);
    expect(runReducer(state, { type: 'fail' })).toEqual({
      status: 'failed',
      evaluations: [EVAL],
    });
    expect(runReducer(IDLE, { type: 'unsupported' })).toEqual({
      status: 'unsupported',
      evaluations: [],
    });
  });
});

describe('analysedRun', () => {
  it('is a finished run of a saved analysis (R-289)', () => {
    expect(analysedRun([EVAL, OTHER])).toEqual({
      status: 'done',
      evaluations: [EVAL, OTHER],
    });
  });
});

describe('completeEvaluations', () => {
  it('is every evaluation, by ply, of a finished run', () => {
    const done = runReducer(evaluated(evaluated(running(), 1, OTHER), 0), {
      type: 'finished',
    });
    expect(completeEvaluations(done, 2)).toEqual([EVAL, OTHER]);
  });

  it('is null for a run that is not finished or has a gap', () => {
    const full = evaluated(evaluated(running(), 1, OTHER), 0);
    expect(completeEvaluations(full, 2)).toBeNull();
    const gap = runReducer(evaluated(running(), 1), { type: 'finished' });
    expect(completeEvaluations(gap, 2)).toBeNull();
    expect(completeEvaluations(analysedRun([EVAL]), 2)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/analysis-run.test.ts'`
Expected: FAIL (`analysedRun`, `completeEvaluations` missing; ply 2 on an empty run is ignored).

- [ ] **Step 3: Implement the reducer.** Replace `analysis-run.ts` with:

```ts
import type { PositionEvaluation } from '@mychess/chess';

export type RunStatus =
  'idle' | 'running' | 'stopped' | 'failed' | 'done' | 'unsupported';

export interface RunState {
  readonly status: RunStatus;
  /** By ply; undefined where the engine has not answered yet (R-290). */
  readonly evaluations: readonly (PositionEvaluation | undefined)[];
}

export type RunAction =
  | { readonly type: 'start' }
  | {
      readonly type: 'evaluated';
      readonly ply: number;
      readonly evaluation: PositionEvaluation;
    }
  | { readonly type: 'finished' }
  | { readonly type: 'stop' }
  | { readonly type: 'fail' }
  | { readonly type: 'unsupported' };

export const IDLE: RunState = { status: 'idle', evaluations: [] };

/** A finished run of a saved analysis (R-289): shown as is, never run again. */
export const analysedRun = (
  evaluations: readonly PositionEvaluation[],
): RunState => ({ status: 'done', evaluations });

const isEmptyPly = (state: RunState, ply: number): boolean =>
  Number.isInteger(ply) && ply >= 0 && state.evaluations[ply] === undefined;

/** The evaluations with `evaluation` at `ply`, dense: a gap is undefined, never a hole. */
const withEvaluation = (
  evaluations: RunState['evaluations'],
  ply: number,
  evaluation: PositionEvaluation,
): (PositionEvaluation | undefined)[] =>
  Array.from({ length: Math.max(evaluations.length, ply + 1) }, (_, i) =>
    i === ply ? evaluation : evaluations[i],
  );

/** The analysis run (R-286): what is evaluated so far, and where it stands. */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return { ...state, status: 'running' };
    case 'evaluated':
      // An empty ply only: a stale or repeated answer never replaces one.
      return state.status === 'running' && isEmptyPly(state, action.ply)
        ? {
            ...state,
            evaluations: withEvaluation(
              state.evaluations,
              action.ply,
              action.evaluation,
            ),
          }
        : state;
    case 'finished':
      return state.status === 'running' ? { ...state, status: 'done' } : state;
    case 'stop':
      return { ...state, status: 'stopped' };
    case 'fail':
      return { ...state, status: 'failed' };
    case 'unsupported':
      return { status: 'unsupported', evaluations: [] };
  }
}

/**
 * The evaluations of a finished run with one per position of a game of
 * `total` positions, by ply: what is saved (R-291). Null for any other run.
 */
export function completeEvaluations(
  state: RunState,
  total: number,
): readonly PositionEvaluation[] | null {
  const known = state.evaluations.filter(
    (e): e is PositionEvaluation => e !== undefined,
  );
  return state.status === 'done' && known.length === total ? known : null;
}
```

- [ ] **Step 4: Run the reducer test**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/analysis-run.test.ts'`
Expected: PASS.

- [ ] **Step 5: Write the failing hook test.** Replace `use-game-analysis.test.tsx` with:

```tsx
import { gamePositions, type PositionEvaluation } from '@mychess/chess';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Engine, EngineEvaluation } from '../../engine/engine';
import { analysedRun } from './analysis-run';
import { useGameAnalysis } from './use-game-analysis';

// Three positions: three parts of one position, each with its own engine.
const FENS = gamePositions(['e4', 'e5']).map((p) => p.fen);
const CP: EngineEvaluation = { score: { kind: 'cp', cp: 10 }, pv: ['g1f3'] };

interface TestEngine extends Engine {
  readonly asked: string[];
  readonly disposed: () => boolean;
  /** Answers the oldest open question; `fail` rejects it. */
  readonly answer: () => void;
  readonly fail: () => void;
}

/** Answers wait for `answer` (or come at once when `instant`); dispose rejects what is open. */
function testEngine(instant = false): TestEngine {
  const asked: string[] = [];
  const open: {
    resolve: (evaluation: EngineEvaluation) => void;
    reject: (reason: Error) => void;
  }[] = [];
  let disposed = false;
  return {
    asked,
    disposed: () => disposed,
    answer: () => {
      open.shift()?.resolve(CP);
    },
    fail: () => {
      open.shift()?.reject(new Error('engine failed'));
    },
    evaluate: (fen) => {
      asked.push(fen);
      if (instant) return Promise.resolve(CP);
      return new Promise((resolve, reject) => {
        open.push({ resolve, reject });
      });
    },
    dispose: () => {
      disposed = true;
      for (const pending of open.splice(0))
        pending.reject(new Error('engine disposed'));
    },
  };
}

function opener(make: () => TestEngine = () => testEngine(true)): {
  readonly open: () => Engine;
  readonly opened: TestEngine[];
} {
  const opened: TestEngine[] = [];
  return {
    opened,
    open: () => {
      const engine = make();
      opened.push(engine);
      return engine;
    },
  };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const counted = (
  evaluations: readonly (PositionEvaluation | undefined)[],
): number => evaluations.filter((e) => e !== undefined).length;

describe('useGameAnalysis', () => {
  it('evaluates every position, one engine per part, ends done and releases every engine', async () => {
    const { open, opened } = opener();
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(opened.map((e) => e.asked)).toEqual(FENS.map((fen) => [fen]));
    expect(counted(result.current.state.evaluations)).toBe(FENS.length);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('stops every engine on Stop', () => {
    const { open, opened } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
      result.current.stop();
    });
    expect(result.current.state.status).toBe('stopped');
    expect(opened).toHaveLength(3);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('stops every engine when the page goes, and asks nothing more', async () => {
    const { open, opened } = opener(() => testEngine());
    const { result, unmount } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    unmount();
    await flush();
    expect(opened.every((e) => e.disposed())).toBe(true);
    expect(opened.flatMap((e) => e.asked)).toHaveLength(3);
  });

  it('stays stopped when Stop rejects the searches in flight', async () => {
    const { open } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    expect(result.current.state).toEqual({
      status: 'stopped',
      evaluations: [],
    });
  });

  it('continues after Stop from each part’s first missing ply, asking no position twice', async () => {
    const first = opener(() => testEngine());
    const second = opener();
    let open = first.open;
    const { result } = renderHook(() => useGameAnalysis(FENS, () => open()));
    act(() => {
      result.current.start();
    });
    act(() => {
      first.opened[0]?.answer();
    });
    await waitFor(() => {
      expect(counted(result.current.state.evaluations)).toBe(1);
    });
    act(() => {
      result.current.stop();
    });
    await act(flush);
    open = second.open;
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(second.opened.map((e) => e.asked)).toEqual([[FENS[1]], [FENS[2]]]);
    expect(counted(result.current.state.evaluations)).toBe(FENS.length);
  });

  it('fails keeping what is done when one engine fails, and stops the others', async () => {
    const { open, opened } = opener(() => testEngine());
    const { result } = renderHook(() => useGameAnalysis(FENS, open));
    act(() => {
      result.current.start();
    });
    act(() => {
      opened[0]?.answer();
    });
    await waitFor(() => {
      expect(counted(result.current.state.evaluations)).toBe(1);
    });
    act(() => {
      opened[1]?.fail();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('failed');
    });
    expect(counted(result.current.state.evaluations)).toBe(1);
    expect(opened.every((e) => e.disposed())).toBe(true);
  });

  it('says unsupported when no engine can start', () => {
    const { result } = renderHook(() =>
      useGameAnalysis(FENS, () => {
        throw new Error('no Worker');
      }),
    );
    act(() => {
      result.current.start();
    });
    expect(result.current.state.status).toBe('unsupported');
  });

  it('starts from a saved analysis without opening an engine (R-289)', () => {
    const open = vi.fn<() => Engine>();
    const saved = FENS.map(() => ({
      score: { kind: 'cp', cp: 0 } as const,
      best: ['g1f3'],
    }));
    const { result } = renderHook(() =>
      useGameAnalysis(FENS, open, analysedRun(saved)),
    );
    expect(result.current.state).toEqual({ status: 'done', evaluations: saved });
    expect(open).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 6: Run it to see it fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/use-game-analysis.test.tsx'`
Expected: FAIL (one engine walks every position; `initial` is not a parameter).

- [ ] **Step 7: Implement the hook.** Replace `use-game-analysis.ts` with:

```ts
'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import { runParts, type PartsRun } from '../../engine/engine-pool';
import { IDLE, runReducer, type RunState } from './analysis-run';

/**
 * Runs the game's positions through engines side by side (R-286, R-290),
 * each part from its first position not evaluated yet. `open` makes one
 * engine; the real one is `openStockfish`. `initial` is where the run
 * starts: a saved analysis starts done (R-289). One game per mount: the
 * page remounts per game id, so `fens` does not change under a run.
 */
export function useGameAnalysis(
  fens: readonly string[],
  open: () => Engine,
  initial: RunState = IDLE,
): { state: RunState; start: () => void; stop: () => void } {
  const [state, dispatch] = useReducer(runReducer, initial);
  const current = useRef<PartsRun | null>(null);
  const evaluations = useRef(state.evaluations);
  evaluations.current = state.evaluations;

  const stop = useCallback(() => {
    const run = current.current;
    current.current = null;
    run?.stop();
    dispatch({ type: 'stop' });
  }, []);

  const start = useCallback(() => {
    if (current.current !== null) stop();
    const known = evaluations.current;
    let run: PartsRun;
    try {
      run = runParts({
        fens,
        open,
        evaluated: (ply) => known[ply] !== undefined,
        onEvaluation: (ply, evaluation) => {
          dispatch({ type: 'evaluated', ply, evaluation });
        },
      });
    } catch {
      dispatch({ type: 'unsupported' }); // no WebAssembly or Worker: the panel says so
      return;
    }
    current.current = run;
    dispatch({ type: 'start' });
    // Only the run still current may end the state: a stopped one's end is old news.
    const settle = (action: 'finished' | 'fail') => () => {
      if (current.current !== run) return;
      current.current = null;
      dispatch({ type: action });
    };
    void run.done.then(settle('finished'), settle('fail'));
  }, [fens, open, stop]);

  useEffect(
    () => () => {
      current.current?.stop();
      current.current = null;
    },
    [],
  );
  return { state, start, stop };
}
```

The pool reports nothing after Stop, so `onEvaluation` needs no guard; the reducer accepts an evaluation only while running and only for an empty ply.

- [ ] **Step 8: Run the game page's tests**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]' src/app/engine`
Expected: PASS, including the slice 1 viewer tests (each `openEngine` call in them makes a new fake engine, and their counts and failure cases hold with one position per part).

- [ ] **Step 9: Commit** (lead):

```bash
node quality/gate.mjs check --static && (cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]' src/app/engine) && git add 'apps/web/src/app/games/[id]/analysis-run.ts' 'apps/web/src/app/games/[id]/analysis-run.test.ts' 'apps/web/src/app/games/[id]/use-game-analysis.ts' 'apps/web/src/app/games/[id]/use-game-analysis.test.tsx' && git commit -m "feat(web): the analysis runs on the engine pool, evaluations kept by ply (#473, R-290)" -- 'apps/web/src/app/games/[id]/analysis-run.ts' 'apps/web/src/app/games/[id]/analysis-run.test.ts' 'apps/web/src/app/games/[id]/use-game-analysis.ts' 'apps/web/src/app/games/[id]/use-game-analysis.test.tsx'
```

---

### Task 9: Saving an analysis on the server (SECURITY: new write endpoint)

The action authenticates, parses the id, loads the Player's game (404 for anyone else's, as the other game actions), and hands the body to the server use case, which parses it with zod, applies `checkSavedAnalysis` over the game's positions and saves it. Refusals are values with catalogue keys; the Player is not shown them (spec), but the keys exist so the rule "refusals are catalogue keys" holds and a test pins it.

**Files:**
- Create: `apps/web/src/server/game-analysis.ts`
- Test: `apps/web/src/server/game-analysis.test.ts`
- Modify: `apps/web/src/app/games/[id]/actions.ts`
- Test: `apps/web/src/app/games/[id]/actions.test.ts`
- Modify: `apps/web/src/i18n/messages/en.json`
- Test: `apps/web/test/feature/game-analysis.test.ts`

- [ ] **Step 1: Catalogue keys.** In `apps/web/src/i18n/messages/en.json`, add a top-level group directly after the top-level `"game": { ... }` group (the one holding `sideUnknown`, `invalid`, `tooLong`, `customStart`):

```json
  "analysis": {
    "malformed": "The analysis could not be read.",
    "wrongCount": "The analysis does not match the game's moves.",
    "scoreOutOfRange": "An evaluation in the analysis is out of range.",
    "wonNotCheckmate": "The analysis calls a position won that is not checkmate.",
    "bestTooLong": "A best line in the analysis is too long.",
    "bestIllegal": "A best line in the analysis has an illegal move.",
    "bestMissing": "A position in the analysis has no best move.",
    "alreadyAnalysed": "This game's analysis is already saved.",
    "gameMissing": "This game is not there any more."
  },
```

- [ ] **Step 2: Write the failing server test** (`apps/web/src/server/game-analysis.test.ts`)

```ts
import {
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  gamePositions,
  type PositionEvaluation,
} from '@mychess/chess';
import type { Account } from '@mychess/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../i18n/catalogue';
import { isMessageKey } from '../i18n/message-key';
import {
  myGameAnalysis,
  saveMyGameAnalysis,
  type SaveAnalysisRefusal,
} from './game-analysis';

const DB = { name: 'the db' };
const NOW = new Date('2026-12-02T10:00:00Z');
const ID = '0b9e7c1e-3f4a-4c5b-8d6e-7f8091a2b3c4';
const ENGINE = 'stockfish-19.0.1-lite';

const db = vi.hoisted(() => ({
  read: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  save: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@mychess/db', () => ({
  savedAnalysis: db.read,
  saveAnalysis: db.save,
}));
vi.mock('./db', () => ({ getDb: () => DB }));

const ACCOUNT: Account = {
  id: 'rokas',
  email: 'rokas@example.test',
  emailVerified: true,
  displayName: 'Rokas',
  entitlement: 'free',
  admin: false,
  disabledAt: null,
  onboardedAt: NOW,
  coachSince: null,
  createdAt: NOW,
};

// 1. e4 e5: three positions, each with a legal best line.
const GAME = { id: ID, positions: gamePositions(['e4', 'e5']) };
const EVALUATIONS: PositionEvaluation[] = [
  { score: { kind: 'cp', cp: 20 }, best: ['e2e4'] },
  { score: { kind: 'cp', cp: 30 }, best: ['g8f6'] },
  { score: { kind: 'cp', cp: 25 }, best: ['g1f3'] },
];

const savedRow = (evaluations: readonly PositionEvaluation[]) => ({
  kind: 'saved',
  analysis: { engine: ENGINE, nodes: 400_000, parts: 4, evaluations, analysedAt: NOW },
});

beforeEach(() => {
  db.read.mockReset();
  db.save.mockReset().mockResolvedValue({ ok: true, value: undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('myGameAnalysis (R-289)', () => {
  it("gives the game's saved evaluations, read for the session account", async () => {
    db.read.mockResolvedValue(savedRow(EVALUATIONS));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toEqual(EVALUATIONS);
    expect(db.read).toHaveBeenCalledExactlyOnceWith(DB, 'rokas', ID);
  });

  it('gives nothing for a game with no saved analysis, and logs nothing', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    db.read.mockResolvedValue({ kind: 'none' });
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  it('treats a row that no longer parses as none, logging its kind only', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    db.read.mockResolvedValue({ kind: 'unreadable' });
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'game analysis: a saved analysis does not parse',
    );
  });

  it('treats a saved analysis that does not fit its game as none, logging the reason only', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    db.read.mockResolvedValue(savedRow(EVALUATIONS.slice(0, 2)));
    expect(await myGameAnalysis(ACCOUNT, GAME)).toBeNull();
    expect(logged).toHaveBeenCalledExactlyOnceWith(
      'game analysis: a saved analysis does not fit its game',
      'analysis.wrongCount',
    );
  });
});

describe('saveMyGameAnalysis (R-291)', () => {
  const submit = (evaluations: unknown) =>
    saveMyGameAnalysis(ACCOUNT, { game: GAME, evaluations, engine: ENGINE, now: NOW });

  it('saves a well-formed analysis with the engine, its budget and its parts', async () => {
    expect(await submit(EVALUATIONS)).toEqual({ ok: true, value: undefined });
    expect(db.save).toHaveBeenCalledExactlyOnceWith(
      DB,
      'rokas',
      ID,
      {
        engine: ENGINE,
        nodes: ENGINE_NODES_PER_POSITION,
        parts: ENGINE_PARTS,
        evaluations: EVALUATIONS,
      },
      NOW,
    );
  });

  it.each([
    ['nothing', null],
    ['text', 'analysis'],
    ['centipawns as text', [{ score: { kind: 'cp', cp: '20' }, best: [] }]],
    ['a field too many', [{ score: { kind: 'cp', cp: 0 }, best: [], depth: 9 }]],
  ])('refuses %s as malformed, saving nothing', async (_, input) => {
    expect(await submit(input)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.malformed' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it('refuses an analysis that does not fit the game, saving nothing', async () => {
    expect(await submit(EVALUATIONS.slice(0, 2))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.wrongCount' },
    });
    expect(db.save).not.toHaveBeenCalled();
  });

  it("answers the store's refusal", async () => {
    db.save.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await submit(EVALUATIONS)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
  });

  it('refuses only with message-catalogue keys', () => {
    const reasons = {
      'analysis.malformed': true,
      'analysis.wrongCount': true,
      'analysis.scoreOutOfRange': true,
      'analysis.wonNotCheckmate': true,
      'analysis.bestTooLong': true,
      'analysis.bestIllegal': true,
      'analysis.bestMissing': true,
      'analysis.alreadyAnalysed': true,
      'analysis.gameMissing': true,
    } satisfies Record<SaveAnalysisRefusal['reason'], true>;
    for (const reason of Object.keys(reasons))
      expect(isMessageKey(MESSAGES, reason), reason).toBe(true);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts src/server/game-analysis.test.ts`
Expected: FAIL, cannot resolve `./game-analysis`.

- [ ] **Step 4: Implement the use case** (`apps/web/src/server/game-analysis.ts`)

```ts
import 'server-only';
// A game's saved analysis (#473; R-289, R-291): read with the game, saved
// once when the Player's browser finishes it. The chess rule decides
// whether a submitted analysis fits the game; the server never runs the
// engine. Every function is scoped to the account, and the db queries
// filter by owner again.
import {
  checkSavedAnalysis,
  ENGINE_NODES_PER_POSITION,
  ENGINE_PARTS,
  positionEvaluationsSchema,
  refuse,
  type GamePosition,
  type PositionEvaluation,
  type Result,
  type SavedAnalysisRefusal,
} from '@mychess/chess';
import {
  saveAnalysis,
  savedAnalysis,
  type AnalysisSaveRefusal,
} from '@mychess/db';
import type { Account } from '@mychess/domain';
import { getDb } from './db';

const MALFORMED = 'analysis.malformed';

/** Why a submitted analysis is not saved: a message-catalogue key. */
export type SaveAnalysisRefusal =
  | SavedAnalysisRefusal
  | AnalysisSaveRefusal
  | { readonly reason: typeof MALFORMED };

export type SaveAnalysisAnswer = Result<undefined, SaveAnalysisRefusal>;

/** The game an analysis is of: its id and its positions, the start first. */
interface AnalysedGame {
  readonly id: string;
  readonly positions: readonly GamePosition[];
}

const fensOf = (game: AnalysedGame): string[] =>
  game.positions.map((p) => p.fen);

/**
 * The saved analysis of one of the account's games, or null. A row that no
 * longer parses, or no longer fits its game, counts as none: the Player can
 * analyse again. The log says which, never the data.
 */
export async function myGameAnalysis(
  account: Account,
  game: AnalysedGame,
): Promise<readonly PositionEvaluation[] | null> {
  const read = await savedAnalysis(getDb(), account.id, game.id);
  if (read.kind === 'none') return null;
  if (read.kind === 'unreadable') {
    console.error('game analysis: a saved analysis does not parse');
    return null;
  }
  const fits = checkSavedAnalysis(fensOf(game), read.analysis.evaluations);
  if (!fits.ok) {
    console.error(
      'game analysis: a saved analysis does not fit its game',
      fits.refusal.reason,
    );
    return null;
  }
  return fits.value;
}

/** What the browser sent, for which game, run by which engine, when. */
interface Submission {
  readonly game: AnalysedGame;
  readonly evaluations: unknown;
  readonly engine: string;
  readonly now: Date;
}

/**
 * Saves a finished analysis of one of the account's games (R-291): parsed,
 * checked against the game's positions, then stored once with the engine,
 * the node budget and the parts it ran at.
 */
export async function saveMyGameAnalysis(
  account: Account,
  { game, evaluations, engine, now }: Submission,
): Promise<SaveAnalysisAnswer> {
  const parsed = positionEvaluationsSchema.safeParse(evaluations);
  if (!parsed.success) return refuse(MALFORMED);
  const checked = checkSavedAnalysis(fensOf(game), parsed.data);
  if (!checked.ok) return checked;
  return saveAnalysis(getDb(), account.id, game.id, {
    record: {
      engine,
      nodes: ENGINE_NODES_PER_POSITION,
      parts: ENGINE_PARTS,
      evaluations: checked.value,
    },
    now,
  });
}
```

- [ ] **Step 5: Run the server test**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts src/server/game-analysis.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing action tests.** In `apps/web/src/app/games/[id]/actions.test.ts`:

Change the import to `import { deleteGameAction, flipGameSideAction, saveGameAnalysisAction } from './actions';`. In `vi.hoisted`, add:

```ts
  myGame: vi.fn<(account: unknown, id: string) => Promise<unknown>>(),
  saveAnalysis: vi.fn<(account: unknown, submission: unknown) => Promise<unknown>>(),
```

Change the `'../../../server/imported-games'` mock to:

```ts
vi.mock('../../../server/imported-games', () => ({
  flipGameSide: server.flip,
  myGame: server.myGame,
  removeGame: server.remove,
}));
vi.mock('../../../server/game-analysis', () => ({
  saveMyGameAnalysis: server.saveAnalysis,
}));
```

In `beforeEach` add:

```ts
  server.myGame.mockReset().mockResolvedValue(GAME);
  server.saveAnalysis.mockReset().mockResolvedValue({ ok: true, value: undefined });
```

with, above `beforeEach`:

```ts
const GAME = { id: ID, positions: [] };
const EVALUATIONS = [{ score: { kind: 'cp', cp: 0 }, best: [] }];
```

And add at the end of the file:

```ts
describe('saveGameAnalysisAction (R-289, R-291)', () => {
  it("hands the body, the session account's game and the engine to the use case", async () => {
    expect(await saveGameAnalysisAction(ID, EVALUATIONS)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(server.myGame).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ID);
    expect(server.saveAnalysis).toHaveBeenCalledExactlyOnceWith(ACCOUNT, {
      game: GAME,
      evaluations: EVALUATIONS,
      engine: 'stockfish-19.0.1-lite',
      now: expect.any(Date),
    });
  });

  it("answers the use case's refusal", async () => {
    server.saveAnalysis.mockResolvedValue({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await saveGameAnalysisAction(ID, EVALUATIONS)).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
  });

  it('is a 404 for a game that is not the players, saving nothing', async () => {
    server.myGame.mockResolvedValue(null);
    await expect(saveGameAnalysisAction(ID, EVALUATIONS)).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(server.saveAnalysis).not.toHaveBeenCalled();
  });

  it('is a 404 for an id that is not a uuid, without loading a game', async () => {
    await expect(saveGameAnalysisAction('nope', EVALUATIONS)).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(server.myGame).not.toHaveBeenCalled();
  });

  it('does nothing for a signed-out request', async () => {
    server.account.mockRejectedValue(new Error('redirect to sign-in'));
    await expect(saveGameAnalysisAction(ID, EVALUATIONS)).rejects.toThrow(
      'redirect',
    );
    expect(server.myGame).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 7: Implement the action.** In `apps/web/src/app/games/[id]/actions.ts`:

Replace the imports from `'../../../server/imported-games'` with:

```ts
import { ENGINE_ID } from '../../engine/stockfish-engine';
import {
  saveMyGameAnalysis,
  type SaveAnalysisAnswer,
} from '../../../server/game-analysis';
import {
  flipGameSide,
  myGame,
  removeGame,
} from '../../../server/imported-games';
```

Append:

```ts
/**
 * Saves the finished analysis of one of the player's games, once (R-289,
 * R-291): the server checks it fits the game and stores it; it never runs
 * the engine. A game that is not theirs is a 404. The body is bounded by
 * the server actions' 3 MB limit (next.config.ts).
 */
export async function saveGameAnalysisAction(
  id: string,
  evaluations: unknown,
): Promise<SaveAnalysisAnswer> {
  const account = await requireOnboarded();
  const game = await myGame(account, parsedId(id));
  if (game === null) notFound();
  return saveMyGameAnalysis(account, {
    game,
    evaluations,
    engine: ENGINE_ID,
    now: new Date(),
  });
}
```

- [ ] **Step 8: Run the action tests**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/actions.test.ts' src/server/game-analysis.test.ts`
Expected: PASS.

- [ ] **Step 9: Write the feature test** (`apps/web/test/feature/game-analysis.test.ts`)

```ts
import {
  ENGINE_NODES_PER_POSITION,
  type PositionEvaluation,
} from '@mychess/chess';
import { addImportedGames, listImportedGames } from '@mychess/db';
import type { GameToStore } from '@mychess/domain';
import { describe, expect, it, vi } from 'vitest';
import { saveGameAnalysisAction } from '../../src/app/games/[id]/actions';
import { ROUTES } from '../../src/lib/routes';
import { onboarded, useRequestHarness } from './support/harness';
import { outcomeOf, request } from './support/request';

vi.mock('next/headers', async () =>
  (await import('./support/request')).nextHeaders(),
);
vi.mock('next/navigation', async () =>
  (await import('./support/request')).nextNavigation(),
);
vi.mock('../../src/server/db', async () =>
  (await import('./support/request')).serverDb(),
);
vi.mock('../../src/server/auth', async (original) =>
  (await import('./support/request')).serverAuth(original),
);

const { db, sql } = useRequestHarness();

const RUTA = 'ruta@example.lt';
const JONAS = 'jonas@example.lt';
const NOW = new Date('2026-12-02T10:00:00Z');

/** Scholar's mate, as an upload stores it. */
const SCHOLARS_MATE: GameToStore = {
  game: 1,
  players: { white: 'Rūta', black: 'Jonas' },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: '[Event "Club"]\n[White "Rūta"]\n[Black "Jonas"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n',
    white: 'Rūta',
    black: 'Jonas',
    result: '1-0',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
  },
  fingerprint: 'scholars-mate',
};

const cp = (value: number, best: string[]): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});

/** What a browser sends for it: one evaluation per position, each line legal. */
const ANALYSIS: readonly PositionEvaluation[] = [
  cp(20, ['e2e4']),
  cp(30, ['e7e5']),
  cp(25, ['d1h5']),
  cp(0, ['b8c6']),
  cp(10, ['f1c4']),
  cp(10, ['g7g6', 'h5f3']),
  { score: { kind: 'mate', moves: 1 }, best: ['h5f7'] },
  { score: { kind: 'won', winner: 'white' }, best: [] },
];

/** Stores the game for `email` and returns its id. */
async function storedGame(email: string): Promise<string> {
  const playerId = await sql.accountId(email);
  await addImportedGames(db, playerId, [SCHOLARS_MATE], NOW);
  const { games } = await listImportedGames(
    db,
    playerId,
    { side: null, outcome: null },
    { offset: 0, limit: 1 },
  );
  const [game] = games;
  if (game === undefined) throw new Error('no game stored');
  return game.id;
}

const savedRows = (): Promise<unknown[]> =>
  sql.rows(
    'select engine, nodes, parts, jsonb_array_length(evaluations) as positions from game_analyses',
  );

describe('saveGameAnalysisAction (R-289, R-291)', () => {
  it("saves a finished analysis of the player's game with the engine, budget and parts", async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await savedRows()).toEqual([
      {
        engine: 'stockfish-19.0.1-lite',
        nodes: ENGINE_NODES_PER_POSITION,
        parts: 4,
        positions: 8,
      },
    ]);
  });

  it('refuses a second save of the same game and keeps the first', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    await saveGameAnalysisAction(id, ANALYSIS);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.alreadyAnalysed' },
    });
    expect(await savedRows()).toHaveLength(1);
  });

  it('refuses an analysis that does not fit the game, saving nothing', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(
      await outcomeOf(saveGameAnalysisAction(id, ANALYSIS.slice(0, 7))),
    ).toEqual({ ok: false, refusal: { reason: 'analysis.wrongCount' } });
    const blackWon = ANALYSIS.map((e, ply) =>
      ply === 7 ? { score: { kind: 'won', winner: 'black' }, best: [] } : e,
    );
    expect(await outcomeOf(saveGameAnalysisAction(id, blackWon))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.wonNotCheckmate', ply: 7 },
    });
    expect(await outcomeOf(saveGameAnalysisAction(id, 'all good'))).toEqual({
      ok: false,
      refusal: { reason: 'analysis.malformed' },
    });
    expect(await savedRows()).toEqual([]);
  });

  it("is a 404 for another player's game, saving nothing", async () => {
    await onboarded(JONAS, 'Jonas');
    const id = await storedGame(JONAS);
    request.cookie = await onboarded(RUTA, 'Rūta');
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      notFound: true,
    });
    expect(await savedRows()).toEqual([]);
  });

  it('saves nothing for a signed-out request', async () => {
    await onboarded(RUTA, 'Rūta');
    const id = await storedGame(RUTA);
    expect(await outcomeOf(saveGameAnalysisAction(id, ANALYSIS))).toEqual({
      redirectedTo: ROUTES.signIn,
    });
    expect(await savedRows()).toEqual([]);
  });
});
```

- [ ] **Step 10: Run the feature test**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.feature.config.ts test/feature/game-analysis.test.ts`
Expected: PASS (5 tests; needs Docker).

- [ ] **Step 11: Commit** (lead):

```bash
node quality/gate.mjs check --static && (cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/server/game-analysis.test.ts 'src/app/games/[id]/actions.test.ts' && pnpm exec vitest run --config vitest.feature.config.ts test/feature/game-analysis.test.ts) && git add apps/web/src/server/game-analysis.ts apps/web/src/server/game-analysis.test.ts 'apps/web/src/app/games/[id]/actions.ts' 'apps/web/src/app/games/[id]/actions.test.ts' apps/web/src/i18n/messages/en.json apps/web/test/feature/game-analysis.test.ts && git commit -m "feat(web): save a finished game analysis once, checked, never re-run (#473, R-289, R-291)" -- apps/web/src/server/game-analysis.ts apps/web/src/server/game-analysis.test.ts 'apps/web/src/app/games/[id]/actions.ts' 'apps/web/src/app/games/[id]/actions.test.ts' apps/web/src/i18n/messages/en.json apps/web/test/feature/game-analysis.test.ts
```

---

### Task 10: The viewer saves when done and opens on a saved analysis; the page warms the engine up

**Files:**
- Modify: `apps/web/src/app/games/[id]/analysis-panel.tsx` (`fromSave`)
- Test: `apps/web/src/app/games/[id]/analysis-panel.test.tsx`
- Modify: `apps/web/src/app/games/[id]/game-viewer.tsx`
- Test: `apps/web/src/app/games/[id]/game-viewer.test.tsx`
- Modify: `apps/web/src/app/games/[id]/page.tsx`
- Test: `apps/web/src/app/games/[id]/page.test.tsx`

- [ ] **Step 1: Failing panel test.** In `analysis-panel.test.tsx`, change the `results` helper to:

```tsx
function results(
  status: RunStatus,
  summary: { white: SideSummary; black: SideSummary } | null = null,
  evaluated = 41,
  fromSave = false,
): void {
  render(
    intl(
      <AnalysisResults
        status={status}
        evaluated={evaluated}
        summary={summary}
        fromSave={fromSave}
      />,
    ),
  );
}
```

and add inside `describe('AnalysisResults', ...)`:

```tsx
  it('leaves the focus alone for a saved analysis shown on opening (R-289)', () => {
    results('done', { white: WHITE, black: BLACK }, 41, true);
    expect(
      screen.getByRole('region', { name: g.summary.title }),
    ).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });
```

- [ ] **Step 2: Implement `fromSave`.** In `analysis-panel.tsx` replace `SummaryCards`'s signature and effect:

```tsx
/**
 * Each side's summary. When a run finishes it takes the focus if the focus
 * was lost, as when the button that had it goes; a focus the Player moved
 * elsewhere stays there. A saved analysis shown on opening never takes it
 * (`takeFocus` false): the page has only just loaded.
 */
function SummaryCards({
  summary,
  takeFocus,
}: {
  readonly summary: Summary;
  readonly takeFocus: boolean;
}): JSX.Element {
  const t = useTranslations('games.game');
  const sides = useTranslations('games.filters');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeFocus && focusLost()) ref.current?.focus({ preventScroll: true });
  }, [takeFocus]);
```

(the rest of `SummaryCards` unchanged; the old comment above it is replaced by the one here). Replace `AnalysisResults` with:

```tsx
/**
 * What the run found (R-286): each side's summary once done, and the
 * credit once the engine has analysed a position (`evaluated` > 0).
 * `fromSave`: the analysis was saved and is shown on opening (R-289).
 */
export function AnalysisResults({
  status,
  evaluated,
  summary,
  fromSave,
}: {
  readonly status: RunStatus;
  readonly evaluated: number;
  readonly summary: Summary | null;
  readonly fromSave: boolean;
}): JSX.Element {
  return (
    <>
      {status === 'done' && summary !== null && (
        <SummaryCards summary={summary} takeFocus={!fromSave} />
      )}
      {evaluated > 0 && <Credit />}
    </>
  );
}
```

- [ ] **Step 3: Failing viewer tests.** In `game-viewer.test.tsx`:

Change the imports' first line to `import { gamePositions, type PositionEvaluation, type Score } from '@mychess/chess';` and the testing-library import to `import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';`.

Under the `vi.mock('../../board/board', ...)` block add:

```tsx
vi.mock('./actions', () => ({
  saveGameAnalysisAction: vi.fn(() =>
    Promise.resolve({ ok: true, value: undefined }),
  ),
}));

const ID = '0b6c8f2e-8f3a-4f0e-9a52-6c1f3d2b7a10';
```

In `open()`, change the element to:

```tsx
      <GameViewer
        id={ID}
        positions={gamePositions(moves)}
        orientation={orientation}
        saved={null}
      />
```

After `LINES`, add:

```tsx
/** The analysis a finished run of the fake engine gives, by ply. */
const SAVED: readonly PositionEvaluation[] = SCORES.map((score, i) => ({
  score,
  best: [...(LINES[i] ?? [])],
}));

type Save = (
  id: string,
  evaluations: readonly PositionEvaluation[],
) => Promise<unknown>;

const saver = () =>
  vi.fn<Save>(() => Promise.resolve({ ok: true, value: undefined }));
```

Replace `openAnalysed` with:

```tsx
function openAnalysed(
  openEngine: () => Engine = fakeEngine,
  {
    save = saver(),
    saved = null,
  }: { save?: Save; saved?: readonly PositionEvaluation[] | null } = {},
): void {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <GameViewer
        id={ID}
        positions={POSITIONS}
        orientation="white"
        saved={saved}
        openEngine={openEngine}
        save={save}
      />
    </NextIntlClientProvider>,
  );
}
```

At the end of the file add:

```tsx
describe('GameViewer saved analysis (R-289, R-291)', () => {
  it('saves the finished analysis once, every position by ply', async () => {
    const save = saver();
    openAnalysed(fakeEngine, { save });
    await analyse();
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    expect(save).toHaveBeenCalledWith(ID, SAVED);
  });

  it('saves nothing for a run that stopped', async () => {
    const save = saver();
    const slow = (): Engine => ({
      ...fakeEngine(),
      evaluate: (position) =>
        FEN.indexOf(position) < 2
          ? fakeEngine().evaluate(position, 0)
          : new Promise(() => undefined),
    });
    openAnalysed(slow, { save });
    fireEvent.click(button(g.analyse));
    await screen.findByText('Analysing 1 of 3 moves');
    fireEvent.click(button(g.stop));
    expect(button(g.continue)).toBeDefined();
    expect(save).not.toHaveBeenCalled();
  });

  it('keeps the analysis on screen, saying nothing more, when the save fails', async () => {
    const save = vi.fn<Save>(() => Promise.reject(new Error('offline')));
    openAnalysed(fakeEngine, { save });
    await analyse();
    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    expect(
      screen.getByRole('group', { name: MESSAGES.games.filters.black }),
    ).toBeDefined();
    expect(analysisSaid()).toBe(g.announce.done);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens on a saved analysis: marks and summary at once, no Analyse, no note, no engine, no save', () => {
    const openEngine = vi.fn<() => Engine>(fakeEngine);
    const save = saver();
    openAnalysed(openEngine, { save, saved: SAVED });
    expect(
      screen.getByRole('group', { name: MESSAGES.games.filters.black })
        .textContent,
    ).toContain('1 blunder');
    const list = screen.getByRole('list', { name: g.moves });
    expect(
      [...list.querySelectorAll('button')].map((b) => b.textContent),
    ).toEqual(['1. e4+0.2', 'e5??+2.5', '2. Nf3+2.5']);
    expect(screen.queryByRole('button', { name: g.analyse })).toBeNull();
    expect(screen.queryByText(g.downloadNote)).toBeNull();
    expect(screen.getByRole('img', { name: g.graph })).toBeDefined();
    expect(document.activeElement).toBe(document.body);
    expect(openEngine).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 4: Run them to see them fail**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/game-viewer.test.tsx' 'src/app/games/[id]/analysis-panel.test.tsx'`
Expected: FAIL (`id`, `saved`, `save` are not props; nothing is saved).

- [ ] **Step 5: Implement the viewer.** In `game-viewer.tsx`:

Change the `@mychess/chess` import to add `type PositionEvaluation,` and the React import to `import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';`. Change `import type { RunState } from './analysis-run';` to:

```tsx
import {
  analysedRun,
  completeEvaluations,
  IDLE,
  type RunState,
} from './analysis-run';
import { saveGameAnalysisAction } from './actions';
```

Replace `useViewerAnalysis` (keep `ViewerAnalysis` from Task 2) with:

```tsx
/**
 * The game's analysis run (R-286) and what it says so far, per move. A
 * saved analysis (R-289) starts the run done.
 */
function useViewerAnalysis(
  positions: readonly GamePosition[],
  openEngine: () => Engine,
  saved: readonly PositionEvaluation[] | null,
): ViewerAnalysis {
  const fens = useMemo(() => positions.map((p) => p.fen), [positions]);
  const { state, start, stop } = useGameAnalysis(
    fens,
    openEngine,
    saved === null ? IDLE : analysedRun(saved),
  );
  const analysis = useMemo(
    () => analyseGame(fens, state.evaluations),
    [fens, state.evaluations],
  );
  const scores = useMemo(() => analysis.moves.map((m) => m?.score), [analysis]);
  const evaluated = scores.filter((s) => s !== undefined).length;
  const marks = useMemo(
    () =>
      analysis.moves.map((m, i) =>
        i === 0 || m === undefined
          ? undefined
          : { score: m.score, label: m.label },
      ),
    [analysis],
  );
  return { run: state, start, stop, analysis, evaluated, scores, marks };
}

/**
 * Sends a finished analysis to be saved, once (R-289, R-291); one shown
 * from the save is never sent again. A refused or failed save leaves the
 * analysis on screen, unsaved: the Player loses only the saving, so
 * nothing is said and nothing is retried.
 */
function useSaveWhenDone(
  run: RunState,
  total: number,
  save: (evaluations: readonly PositionEvaluation[]) => Promise<unknown>,
  alreadySaved: boolean,
): void {
  const sent = useRef(alreadySaved);
  useEffect(() => {
    if (sent.current) return;
    const evaluations = completeEvaluations(run, total);
    if (evaluations === null) return;
    sent.current = true;
    void save(evaluations).catch(() => undefined);
  }, [run, total, save]);
}
```

In `SidePanel`, add the prop `fromSave` (type `readonly fromSave: boolean;`, destructured beside `onGoto`) and pass `fromSave={fromSave}` to `<AnalysisResults ...>`.

Replace `GameViewer`'s comment, signature and first lines (up to `const viewer = ...`) with:

```tsx
/**
 * A stored game to step through (#434): the board on the player's side,
 * the step buttons and keys, and the move list. It plays nothing: the board
 * has no moves to offer. Analyse runs `openEngine` (Stockfish by default)
 * over it in the browser (R-286, R-290); a finished analysis is sent to
 * `save` once (R-289). A `saved` analysis is shown at once, with no
 * Analyse.
 */
export function GameViewer({
  id,
  positions,
  orientation,
  saved,
  openEngine = openStockfish,
  save = saveGameAnalysisAction,
}: {
  readonly id: string;
  readonly positions: readonly GamePosition[];
  readonly orientation: 'white' | 'black';
  readonly saved: readonly PositionEvaluation[] | null;
  readonly openEngine?: () => Engine;
  readonly save?: (
    id: string,
    evaluations: readonly PositionEvaluation[],
  ) => Promise<unknown>;
}): JSX.Element {
  const t = useTranslations('games.game');
  const [ply, setPly] = useState(0);
  const last = positions.length - 1;
  useStepKeys(last, setPly);
  const viewer = useViewerAnalysis(positions, openEngine, saved);
  const saveGame = useCallback(
    (evaluations: readonly PositionEvaluation[]) => save(id, evaluations),
    [save, id],
  );
  useSaveWhenDone(viewer.run, positions.length, saveGame, saved !== null);
```

and in its `<SidePanel ...>` add `fromSave={saved !== null}`.

- [ ] **Step 6: Run the viewer and panel tests**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/game-viewer.test.tsx' 'src/app/games/[id]/analysis-panel.test.tsx'`
Expected: PASS.

- [ ] **Step 7: Failing page tests.** In `page.test.tsx`:

In `vi.hoisted` add `analysis: vi.fn<(account: unknown, game: unknown) => Promise<unknown>>(),`. After the `'../../../server/imported-games'` mock add:

```tsx
vi.mock('../../../server/game-analysis', () => ({
  myGameAnalysis: server.analysis,
}));
```

Replace the `./game-viewer` mock with:

```tsx
vi.mock('./game-viewer', () => ({
  GameViewer: (props: {
    id: string;
    positions: unknown[];
    orientation: string;
    saved: unknown[] | null;
  }) => (
    <p
      data-testid="viewer"
      data-id={props.id}
      data-saved={props.saved === null ? 'none' : String(props.saved.length)}
    >{`${String(props.positions.length)} ${props.orientation}`}</p>
  ),
}));
```

In `beforeEach` add `server.analysis.mockReset().mockResolvedValue(null);`. Add, inside `describe('the game page (#434)', ...)`:

```tsx
  describe('a saved analysis (R-289)', () => {
    const SAVED = [0, 1, 2].map(() => ({
      score: { kind: 'cp', cp: 0 },
      best: ['g1f3'],
    }));
    const prefetched = (): (string | null)[] =>
      [...document.querySelectorAll('link[rel="prefetch"]')].map((l) =>
        l.getAttribute('href'),
      );

    it("gives the viewer the game's saved analysis, read for the session account", async () => {
      server.analysis.mockResolvedValue(SAVED);
      await open();
      expect(server.analysis).toHaveBeenCalledExactlyOnceWith(
        { id: 'rokas' },
        GAME,
      );
      const viewer = screen.getByTestId('viewer');
      expect(viewer.getAttribute('data-saved')).toBe('3');
      expect(viewer.getAttribute('data-id')).toBe(ID);
    });

    it('fetches the engine ahead for a game with no saved analysis: the worker and its binary', async () => {
      await open();
      expect(screen.getByTestId('viewer').getAttribute('data-saved')).toBe(
        'none',
      );
      expect(prefetched()).toEqual([
        '/engine/stockfish-19.0.1/stockfish-19-lite-single.js',
        '/engine/stockfish-19.0.1/stockfish-19-lite-single.wasm',
      ]);
    });

    it('fetches nothing ahead for a game whose analysis is saved', async () => {
      server.analysis.mockResolvedValue(SAVED);
      await open();
      expect(prefetched()).toEqual([]);
    });
  });
```

- [ ] **Step 8: Implement the page.** In `page.tsx`:

Add imports:

```tsx
import { myGameAnalysis } from '../../../server/game-analysis';
import { ENGINE_FILES } from '../../engine/stockfish-engine';
```

Replace the body of `GamePage` from `const game = ...` to the end of its `return` with:

```tsx
  const game = await myGame(account, id);
  if (game === null) notFound();
  const saved = await myGameAnalysis(account, game);
  return (
    <main className={`${CONTENT} gap-6`}>
      {saved === null && <EngineWarmUp />}
      <GameHeader game={game} />
      <GameViewer
        id={game.id}
        positions={game.positions}
        orientation={game.side}
        saved={saved}
      />
      <LichessLink game={game} />
      <GameActions id={game.id} side={game.side} />
    </main>
  );
```

Change the page's comment to: "One of the player's stored games (#434): the board to step through, its moves, its saved analysis if any (R-289), and what to change about it. A game that is not the session player's, a malformed id included, is a 404." Add below `GamePage`:

```tsx
/**
 * Lets the browser fetch the engine before Analyse, for a game with no
 * saved analysis (#473): the files only, no worker starts. React places
 * the links in the head.
 */
function EngineWarmUp(): JSX.Element {
  return (
    <>
      <link rel="prefetch" href={ENGINE_FILES.worker} />
      <link rel="prefetch" href={ENGINE_FILES.wasm} />
    </>
  );
}
```

- [ ] **Step 9: Run the game page's tests**

Run (from `apps/web`): `pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]'`
Expected: PASS.

- [ ] **Step 10: ux-designer** checks the game page with a saved analysis at phone and desktop width in both themes (nothing new is drawn; the Analyse button and the note are gone, the summary is there at once). No token or copy changes expected.

- [ ] **Step 11: Commit** (lead):

```bash
node quality/gate.mjs check --static && (cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]' src/app/engine src/server/game-analysis.test.ts) && git add 'apps/web/src/app/games/[id]' && git commit -m "feat(web): a finished analysis is saved and shown at once on reopening; the engine is fetched ahead (#473, R-289)" -- 'apps/web/src/app/games/[id]'
```

---

### Task 11: End to end, the timing, and the records

**Files:**
- Modify: `apps/web/e2e/game-analysis.spec.ts`
- Modify: `packages/chess/src/analysis/game-analysis.ts` (`ENGINE_PARTS` comment, with the timing measured here)
- Modify: `docs/adr/0011-engine-analysis-in-the-browser.md`

- [ ] **Step 1: The journey.** In `apps/web/e2e/game-analysis.spec.ts`, change the header comment's first line to `// Analyse on a game of My games (#469, #473, R-286 to R-291, docs/personas/u1400.md):` and add after its last line `// The finished analysis is saved with the game; reopening shows it at once.`.

In the U1 test, replace from `await expect(page.getByText(t.downloadNote, { exact: true })).toBeVisible();` through the line `await expect(summary).toBeVisible({ timeout: 150_000 });` with:

```ts
    await expect(page.getByText(t.downloadNote, { exact: true })).toBeVisible();
    // Not analysed yet: the engine's files are fetched ahead.
    await expect(
      page.locator('link[rel="prefetch"][href^="/engine/"]'),
    ).toHaveCount(2);
    // The save is the only server action after Analyse (R-289).
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.request().headers()['next-action'] !== undefined,
    );
    await page.getByRole('button', { name: t.analyse, exact: true }).click();
    // No check for Stop here: 7 positions can finish before it is seen;
    // Stop and Continue are covered by the component tests.

    // The real engine: 7 positions in four parallel parts (R-290), a few
    // seconds on a CI runner; the timeout keeps slice 1's margin.
    const summary = page.getByRole('region', {
      name: t.summary.title,
      exact: true,
    });
    await expect(summary).toBeVisible({ timeout: 150_000 });
    expect((await saved).ok()).toBe(true);
```

At the end of the test (after the credit loop) add:

```ts
    // Reopened: the saved analysis is there at once, with nothing to run.
    await page.reload();
    await expect(summary).toBeVisible();
    await expect(moves).toContainText('Nf6??');
    await expect(
      page.getByRole('button', { name: t.analyse, exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText(t.downloadNote, { exact: true })).toHaveCount(0);
    await expect(
      page.locator('link[rel="prefetch"][href^="/engine/"]'),
    ).toHaveCount(0);
```

(`summary` and `moves` are locators: they find the reloaded page's elements.)

- [ ] **Step 2: Run E2E locally** against a production build: `pnpm --filter @mychess/web build`, then from `apps/web` `pnpm exec playwright test e2e/game-analysis.spec.ts e2e/client-bundle.spec.ts`.
Expected: PASS on desktop-chromium and the mobile project. Delete the e2e accounts after a local run (docs/agent-team.md).

- [ ] **Step 3: Time it (R-290).** On the local production build, open the 41-move game used in #469 task 11 and #473 (82 positions) in Chrome on the Apple M4, press Analyse and time it to the summary, four runs.
  - Target: about 10 s (the #473 prototype measured 10.4 s); the phone figure is computed at 4x (Chromium cannot throttle a worker).
  - If the mean is outside 8-14 s, stop and tell the lead with the numbers (do not change `ENGINE_PARTS` or the budget: both are rulings).
  - Replace the last sentence of `ENGINE_PARTS`'s comment in `packages/chess/src/analysis/game-analysis.ts` with the measured result, in this form (numbers from the runs):

```ts
 * each walked forward by its own single-threaded worker. Measured in #473
 * on the same 41-move game, production build, Chromium on an Apple M4:
 * 26.7 s on one worker; with the pool, <min>-<max> s (mean <mean> s, four
 * runs), so a mid-range phone at 4x slower takes about <4 x mean> s.
```

- [ ] **Step 4: ADR 0011.** In `docs/adr/0011-engine-analysis-in-the-browser.md`, at the end of the status line (after "...the engine still runs in the browser)."), add: ` Amended 2026-12-02 by R-290: four single-threaded engines run in parallel, each on a fixed quarter of the game's positions, so an uninterrupted analysis is still the same on every device.`

- [ ] **Step 5: Full gate, then commit and push** (lead):

```bash
node quality/gate.mjs check && git add apps/web/e2e/game-analysis.spec.ts packages/chess/src/analysis/game-analysis.ts docs/adr/0011-engine-analysis-in-the-browser.md && git commit -m "test(e2e): a finished analysis is saved and shown at once on reopening; pool timed (#473, R-289, R-290)" -- apps/web/e2e/game-analysis.spec.ts packages/chess/src/analysis/game-analysis.ts docs/adr/0011-engine-analysis-in-the-browser.md && git push
```

Expected: gate PASSED; CI green on every job including both mobile parts; the migration runs on deploy.

---

### After the slice

- `mp-code-review` on the slice's diff; `improve-codebase-architecture` on its files; `retro` (CLAUDE.md).
- security-reviewer (Tasks 5 and 9): the new server action (auth, owner-only load, 404 for others, zod at the edge, 3 MB body limit, a game saved once, no engine run on the server); the repository's owner filter on both read and write; the export carries the analysis and the cascades delete it.
- Close #473 with the commit range, the CI run and the measured timing; leave #469's later slices (Opponents' games) as they are (R-289 covers Imported games only).

---

## Self-review

**Placeholder scan.** No "TBD" or "similar to Task N"; every test and implementation is written out. The only fill-in is Task 11 Step 3's measured numbers, which can only come from the run.

**Type consistency.**
- `PositionEvaluation` (chess) is the element type everywhere: `analyseGame(fens, readonly (PositionEvaluation | undefined)[])`, `RunState.evaluations`, `checkSavedAnalysis(fens, readonly PositionEvaluation[])`, `AnalysisRecord.evaluations`, `myGameAnalysis(): readonly PositionEvaluation[] | null`, `GameViewer.saved`.
- `GameAnalysis.moves: readonly (MoveAnalysis | undefined)[]` (Task 2); the viewer reads `m?.score`, `best-move.tsx` already takes `MoveAnalysis | undefined`.
- Refusals: `SavedAnalysisRefusal` (chess, with optional `ply`), `AnalysisSaveRefusal` (db), `{ reason: 'analysis.malformed' }` (web) form `SaveAnalysisRefusal`; every reason is in `en.json` `analysis.*`, pinned by the `satisfies Record<..., true>` test.
- `runParts(request: PartsRequest): PartsRun` (Task 7) is what the hook calls (Task 8); `ENGINE_FILES.wasm` and `ENGINE_ID` (Task 7) are what the page (Task 10) and the action (Task 9) use.
- `saveAnalysis(db, playerId, gameId, { record, now })`: the spec's signature plus `now` in an options object (eslint max-params), as `addImportedGamesWithCursor` takes it (times injected, stored in UTC).

**Spec coverage**

| Spec item | Task |
| --- | --- |
| Parallel engines on fixed quarters; `splitIntoParts`, `ENGINE_PARTS = 4` beside the budget (R-290) | 1, 7 |
| `analyseGame` accepts gaps; a move analysed when both positions are; summary when all are; RangeError kept | 2 |
| `checkSavedAnalysis`: count, cp +-100,000, mate 1..500, won only on the mating side's checkmate, best line <= 40 moves each legal, empty only where the game is over; catalogue keys | 3 (note for the lead on insufficient material) |
| Table `game_analyses` (game_id PK FK cascade, engine, nodes, parts, evaluations jsonb, created_at), one generated and reviewed migration | 4 |
| `savedAnalysis` (zod-parsed, owner only), `saveAnalysis` (transaction, game row locked, insert on conflict do nothing, `alreadyAnalysed`) | 5 |
| Deleted with the game and the account | 5 |
| Export: each game's `analysis: { engine, nodes, parts, analysedAt, evaluations } | null`, no labels or accuracy | 6 |
| Engine pool `runParts`: one engine per part, walks forward, reports with ply, Stop disposes all, one failure fails all | 7 |
| Reducer keeps evaluations by ply with gaps, accepts only an empty ply; progress counts evaluated positions | 8 (progress count from Task 2) |
| Continue resumes every part from its first missing ply; Try again likewise | 7, 8 |
| Save once when done via `saveGameAnalysisAction`: auth, zod, load, check, save, answer; refusal or network failure leaves it unsaved, nothing said, no retry | 9, 10 |
| Reopening: page loads the saved analysis; viewer starts done, no Analyse, no note | 10 |
| Warm-up: `<link rel="prefetch">` for the engine `.js` and `.wasm` only when unsaved; workers start only on Analyse | 7 (`ENGINE_FILES.wasm`), 10 |
| No separate rate limit (saved once, 5,000 games, 3 MB body) | 5 (`alreadyAnalysed`), 9 (comment) |
| Errors: a part fails, the run fails; save refused stays unsaved; schema drift treated as none, logged by kind | 7, 8, 9, 10 |
| Testing: chess, db, web (pool, reducer, action, viewer from saved, prefetch only when unsaved), E2E reload | 1-3, 5-6, 7-10, 11 |
| Records: ENGINE comments cite R-290; ADR 0011 notes R-290 | 1, 11 |
| Determinism: fresh hash per part's worker; Continue's new worker documented | 7 (pool comment), plan header |
| Out of scope (coach visibility, Deviation, re-run, partial saves, Opponents' games, #470, #471) | not planned |
