# Engine analysis of My games (slice 1 of #469) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a game of My games (`/games/[id]`) the Player presses Analyse and gets Stockfish's move-by-move analysis in the browser: an evaluation per move, a clickable graph, Inaccuracy/Mistake/Blunder labels with the better move, and an accuracy per side (R-286, R-287, R-288).

**Architecture:** Lichess's rules (win %, labels, accuracy) are pure functions in `packages/chess/src/analysis/`, ported line by line from lila and scalachess and tested against lila's own test cases. The engine is Stockfish 19.0.1's lite single-threaded WASM build, vendored unmodified under `apps/web/public/engine/` and spoken to over UCI in a Web Worker behind a small `Engine` interface. A pure run reducer and one hook drive the analysis; the viewer renders it. Nothing is stored or sent to the server.

**Tech Stack:** TypeScript, chess.js 1.4.0, zod, fast-check, React 19 / Next.js App Router, next-intl, Vitest + Testing Library, Playwright, Stockfish.js 19.0.1 (GPLv3).

**Spec:** `docs/superpowers/specs/2026-12-02-engine-game-analysis-design.md`. ADR 0011. Rulings R-286 to R-288.

**Sources ported (record in code comments):**
- lila `f8b5c977c3f45ce3d038cc4dbbbc687a0e5b00fb`: `modules/tree/src/main/Advice.scala`, `modules/analyse/src/main/AccuracyPercent.scala`, `modules/analyse/src/test/AccuracyPercentTest.scala`, `modules/tree/src/main/eval.scala` (`forceAsCp`).
- scalachess `19e9ef9fb99d2bb4dff8968d733335850f4a99d1`: `core/src/main/scala/eval.scala` (`WinPercent`, `winningChances`, `Cp.CEILING`).
- scalalib `d5eceb91153d97d2ee49cedc519243c7950167a2`: `lila/src/main/scala/Maths.scala` (`weightedMean`, `harmonicMean`, `standardDeviation`, population).

**Working rules (CLAUDE.md, docs/agent-team.md):** edit source with Edit/Write only; tests with the code, test first; no `any`, no `!`, no suppression comments; complexity <= 10; every user-visible string in `apps/web/src/i18n/messages/en.json`. Before each commit: `node quality/gate.mjs check --static` and the changed packages' tests, chained with `&&`, never piped. Commits reference `#469`. Only the lead commits.

---

## File structure

| File | Responsibility |
| --- | --- |
| `packages/chess/src/analysis/score.ts` | `Score` (White's side), conversion from the side to move, `winningChances`, `winPercent` |
| `packages/chess/src/analysis/advice.ts` | `adviceOf(prev, next, mover)`: lila's Inaccuracy/Mistake/Blunder |
| `packages/chess/src/analysis/accuracy.ts` | `gameAccuracy(start, scores)`: lila's per-side accuracy |
| `packages/chess/src/analysis/uci-line.ts` | `uciLineToSan(fen, uci)`: an engine line as SAN |
| `packages/chess/src/analysis/game-analysis.ts` | `terminalScore`, `analyseGame`, `ENGINE_NODES_PER_POSITION` |
| `packages/chess/src/index.ts` | exports the above |
| `apps/web/public/engine/stockfish-19.0.1/*` | vendored engine files, licence, source note |
| `apps/web/src/app/engine/engine.ts` | `Engine` interface, `EngineEvaluation` |
| `apps/web/src/app/engine/uci.ts` | parsing Stockfish's UCI output |
| `apps/web/src/app/engine/stockfish-engine.ts` | `createStockfishEngine(worker)`, `openStockfish()` |
| `apps/web/src/app/games/[id]/analysis-run.ts` | pure run reducer (idle, running, stopped, failed, done, unsupported) |
| `apps/web/src/app/games/[id]/use-game-analysis.ts` | the hook that walks the positions through the engine |
| `apps/web/src/app/games/[id]/eval-text.ts` | `+0.8`, `#-3`, `1-0` |
| `apps/web/src/app/games/[id]/eval-graph.tsx` | the SVG graph, click to jump |
| `apps/web/src/app/games/[id]/analysis-panel.tsx` | button, progress, notes, summary, credit |
| `apps/web/src/app/games/[id]/best-move.tsx` | "Best was ..." line and the arrow shape |
| `apps/web/src/app/games/[id]/game-moves.tsx` | gains per-move marks |
| `apps/web/src/app/games/[id]/game-viewer.tsx` | wires it together |
| `apps/web/src/app/tokens.css` | three label colour tokens (ux-designer) |
| `apps/web/e2e/game-analysis.spec.ts` | real engine on a short game |

---

### Task 0: Owner prerequisite: keep the vendored engine out of ESLint

ESLint lints `.` and `eslint.config.mjs` is gate config that agents cannot edit; the vendored `stockfish-19-lite-single.js` would fail lint.

- [ ] **Step 1 (owner, by hand):** in `eslint.config.mjs`, in the first `ignores` array (the global one, around line 110), add after `'**/coverage/',`:

```js
      // Stockfish.js, vendored unmodified (ADR 0011): third-party build output.
      'apps/web/public/engine/',
```

- [ ] **Step 2:** commit it yourself: `git commit -m "chore: ESLint ignores the vendored engine (#469)" -- eslint.config.mjs`.

Tasks 1-5 and 7-10 do not depend on this; Task 6 does.

Done 2026-12-02 (4157463d). The owner also approved, the same day, adding `apps/web/public/engine/**` to `knip.json` `ignore`: the worker loads the file by URL, so knip saw it as unused (5613f645).

---

### Task 1: Score and win %

**Files:**
- Create: `packages/chess/src/analysis/score.ts`
- Test: `packages/chess/src/analysis/score.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  fromSideToMove,
  winningChances,
  winPercent,
  type Score,
} from './score';

describe('winningChances (scalachess WinPercent.winningChances)', () => {
  it('is 0 for an equal position', () => {
    expect(winningChances(0)).toBe(0);
  });
  it('follows the logistic curve with multiplier -0.00368208', () => {
    expect(winningChances(100)).toBeCloseTo(0.182052, 5);
    expect(winningChances(-300)).toBeCloseTo(-0.502251, 5);
  });
  it('stays within -1 and 1 and rises with the score', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5000, max: 5000 }), (cp) => {
        const w = winningChances(cp);
        expect(w).toBeGreaterThanOrEqual(-1);
        expect(w).toBeLessThanOrEqual(1);
        expect(winningChances(cp + 1)).toBeGreaterThanOrEqual(w);
      }),
    );
  });
});

describe('winPercent (scalachess WinPercent.fromScore)', () => {
  const cp = (value: number): Score => ({ kind: 'cp', cp: value });
  it('is 50 at 0 and clamps centipawns at 1000', () => {
    expect(winPercent(cp(0))).toBe(50);
    expect(winPercent(cp(5000))).toBe(winPercent(cp(1000)));
    expect(winPercent(cp(-5000))).toBe(winPercent(cp(-1000)));
  });
  it('treats a mate as the 1000 ceiling for the mating side', () => {
    expect(winPercent({ kind: 'mate', moves: 3 })).toBe(winPercent(cp(1000)));
    expect(winPercent({ kind: 'mate', moves: -2 })).toBe(
      winPercent(cp(-1000)),
    );
  });
  it('treats a won game as the ceiling for the winner', () => {
    expect(winPercent({ kind: 'won', winner: 'white' })).toBe(
      winPercent(cp(1000)),
    );
    expect(winPercent({ kind: 'won', winner: 'black' })).toBe(
      winPercent(cp(-1000)),
    );
  });
});

describe('fromSideToMove', () => {
  it('keeps a score of White to move as it is', () => {
    expect(fromSideToMove({ kind: 'cp', cp: 34 }, 'w')).toEqual({
      kind: 'cp',
      cp: 34,
    });
  });
  it('turns a score of Black to move to White's side', () => {
    expect(fromSideToMove({ kind: 'cp', cp: 34 }, 'b')).toEqual({
      kind: 'cp',
      cp: -34,
    });
    expect(fromSideToMove({ kind: 'mate', moves: 2 }, 'b')).toEqual({
      kind: 'mate',
      moves: -2,
    });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/score.test.ts`
Expected: FAIL, cannot resolve `./score`.

- [ ] **Step 3: Implement**

```ts
// Engine scores and win percentages, ported from scalachess
// core/src/main/scala/eval.scala at 19e9ef9f (WinPercent, Cp.CEILING).

/**
 * An evaluation from White's side (R-287): centipawns, a forced mate in
 * `moves` (positive: White mates), or a game already decided on the board.
 */
export type Score =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number }
  | { readonly kind: 'won'; readonly winner: 'white' | 'black' };

/** An engine score as UCI reports it: from the side to move. */
export type MoverScore =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number };

const CEILING = 1000;
const MULTIPLIER = -0.00368208; // lila pull request 11148

/** A UCI score turned to White's side. */
export function fromSideToMove(score: MoverScore, turn: 'w' | 'b'): Score {
  if (turn === 'w') return score;
  return score.kind === 'cp'
    ? { kind: 'cp', cp: -score.cp }
    : { kind: 'mate', moves: -score.moves };
}

/** -1..1: how likely White is to win at `cp` centipawns. */
export function winningChances(cp: number): number {
  const chances = 2 / (1 + Math.exp(MULTIPLIER * cp)) - 1;
  return Math.min(1, Math.max(-1, chances));
}

/** Centipawns as scalachess's `forceAsCp` then `ceiled`: mates hit the ceiling. */
export function ceiledCp(score: Score): number {
  if (score.kind === 'cp') return Math.min(CEILING, Math.max(-CEILING, score.cp));
  if (score.kind === 'mate') return score.moves > 0 ? CEILING : -CEILING;
  return score.winner === 'white' ? CEILING : -CEILING;
}

/** 0..100: White's chance to win the position. */
export function winPercent(score: Score): number {
  return 50 + 50 * winningChances(ceiledCp(score));
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/score.test.ts`
Expected: PASS (3 describe blocks).

- [ ] **Step 5: Commit** (lead): `git add packages/chess/src/analysis/score.ts packages/chess/src/analysis/score.test.ts && git commit -m "feat(chess): engine scores and win percent, as Lichess (#469)" -- packages/chess/src/analysis/score.ts packages/chess/src/analysis/score.test.ts`

---

### Task 2: Inaccuracy, Mistake, Blunder

**Files:**
- Create: `packages/chess/src/analysis/advice.ts`
- Test: `packages/chess/src/analysis/advice.test.ts`

lila's `Advice.apply` tries the centipawn rule first, then the mate rule. `mover` is the side that played the move between `prev` and `next`. lila's `Mate(0)` (the side to move is mated) is our `won` for the other side; lila's `MateGiven` is `won` for the mover.

- [ ] **Step 1: Write the failing test**

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { adviceOf, type MoveLabel } from './advice';
import type { Score } from './score';

const cp = (value: number): Score => ({ kind: 'cp', cp: value });
const mate = (moves: number): Score => ({ kind: 'mate', moves });
const RANK: Record<MoveLabel | 'none', number> = {
  none: 0,
  inaccuracy: 1,
  mistake: 2,
  blunder: 3,
};

describe('adviceOf, centipawns (lila CpAdvice)', () => {
  it('marks nothing for a move that keeps the evaluation', () => {
    expect(adviceOf(cp(30), cp(25), 'white')).toBeNull();
  });
  it('marks by the drop in winning chances: 0.1, 0.2, 0.3', () => {
    // winningChances: 0 -> 0, -55 -> -0.1009, -112 -> -0.2033, -175 -> -0.3115
    expect(adviceOf(cp(0), cp(-55), 'white')).toBe('inaccuracy');
    expect(adviceOf(cp(0), cp(-112), 'white')).toBe('mistake');
    expect(adviceOf(cp(0), cp(-175), 'white')).toBe('blunder');
  });
  it('reads a drop from Black's side for a Black move', () => {
    expect(adviceOf(cp(0), cp(175), 'black')).toBe('blunder');
    expect(adviceOf(cp(0), cp(-175), 'black')).toBeNull();
  });
  it('never marks a move that improves the mover's chances', () => {
    expect(adviceOf(cp(-300), cp(200), 'white')).toBeNull();
  });
  it('gives a larger drop a label at least as severe', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -900, max: 900 }),
        fc.integer({ min: 0, max: 900 }),
        fc.integer({ min: 0, max: 300 }),
        (start, drop, more) => {
          const small = adviceOf(cp(start), cp(start - drop), 'white');
          const big = adviceOf(cp(start), cp(start - drop - more), 'white');
          expect(RANK[big ?? 'none']).toBeGreaterThanOrEqual(
            RANK[small ?? 'none'],
          );
        },
      ),
    );
  });
});

describe('adviceOf, mates (lila MateAdvice)', () => {
  it('marks a move that lets the opponent mate, by how lost it was', () => {
    expect(adviceOf(cp(0), mate(-4), 'white')).toBe('blunder');
    expect(adviceOf(cp(-800), mate(-4), 'white')).toBe('mistake');
    expect(adviceOf(cp(-1000), mate(-4), 'white')).toBe('inaccuracy');
    expect(adviceOf(cp(0), mate(4), 'black')).toBe('blunder');
  });
  it('marks a move that loses a forced mate, by what is left', () => {
    expect(adviceOf(mate(3), cp(200), 'white')).toBe('blunder');
    expect(adviceOf(mate(3), cp(800), 'white')).toBe('mistake');
    expect(adviceOf(mate(3), cp(1000), 'white')).toBe('inaccuracy');
    expect(adviceOf(mate(3), mate(-2), 'white')).toBe('blunder');
  });
  it('marks nothing for a slower mate or for mating', () => {
    expect(adviceOf(mate(2), mate(5), 'white')).toBeNull();
    expect(adviceOf(mate(1), { kind: 'won', winner: 'white' }, 'white')).toBeNull();
  });
  it('treats being mated on the board like a mate against the mover', () => {
    expect(adviceOf(cp(0), { kind: 'won', winner: 'black' }, 'white')).toBe(
      'blunder',
    );
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/advice.test.ts`
Expected: FAIL, cannot resolve `./advice`.

- [ ] **Step 3: Implement**

```ts
// Move labels, ported from lila modules/tree/src/main/Advice.scala at
// f8b5c977 (CpAdvice, MateSequence, MateAdvice). R-287.
import { winningChances, type Score } from './score';

export type MoveLabel = 'inaccuracy' | 'mistake' | 'blunder';
export type Side = 'white' | 'black';

const DROPS: readonly (readonly [number, MoveLabel])[] = [
  [0.3, 'blunder'],
  [0.2, 'mistake'],
  [0.1, 'inaccuracy'],
];

/** A score from `side`'s point of view, in lila's Score terms. */
type PovScore =
  | { readonly kind: 'cp'; readonly cp: number }
  | { readonly kind: 'mate'; readonly moves: number }
  | { readonly kind: 'mated' }
  | { readonly kind: 'mateGiven' };

function pov(score: Score, side: Side): PovScore {
  const sign = side === 'white' ? 1 : -1;
  if (score.kind === 'cp') return { kind: 'cp', cp: sign * score.cp };
  if (score.kind === 'mate') return { kind: 'mate', moves: sign * score.moves };
  return score.winner === side ? { kind: 'mateGiven' } : { kind: 'mated' };
}

function cpAdvice(prev: number, next: number, mover: Side): MoveLabel | null {
  const change = winningChances(next) - winningChances(prev);
  const drop = mover === 'white' ? -change : change;
  return DROPS.find(([threshold]) => threshold <= drop)?.[1] ?? null;
}

type Sequence = 'created' | 'lost';

function sequenceOf(prev: PovScore, next: PovScore): Sequence | null {
  const nextLoses =
    next.kind === 'mated' || (next.kind === 'mate' && next.moves < 0);
  if (prev.kind === 'cp' && nextLoses) return 'created';
  const prevWins = prev.kind === 'mate' && prev.moves > 0;
  const nextWinsByMate = next.kind === 'mate' && next.moves > 0;
  if (prevWins && !nextWinsByMate && next.kind !== 'mateGiven') return 'lost';
  return null;
}

const cpOrZero = (score: PovScore): number =>
  score.kind === 'cp' ? score.cp : 0;

function bySize(value: number, inaccuracy: number, mistake: number): MoveLabel {
  if (value > inaccuracy) return 'inaccuracy';
  if (value > mistake) return 'mistake';
  return 'blunder';
}

function mateAdvice(prev: Score, next: Score, mover: Side): MoveLabel | null {
  const before = pov(prev, mover);
  const after = pov(next, mover);
  const sequence = sequenceOf(before, after);
  if (sequence === 'created') return bySize(-cpOrZero(before), 999, 700);
  if (sequence === 'lost') return bySize(cpOrZero(after), 999, 700);
  return null;
}

/**
 * The label of `mover`'s move from `prev` to `next` (both from White's
 * side), or null: lila's centipawn rule when both are centipawns, else its
 * mate rule.
 */
export function adviceOf(prev: Score, next: Score, mover: Side): MoveLabel | null {
  if (prev.kind === 'cp' && next.kind === 'cp')
    return cpAdvice(prev.cp, next.cp, mover);
  return mateAdvice(prev, next, mover);
}
```

Note on `bySize` for `created`: lila checks `prevPovCpOrZero < -999` then `< -700`; `-cpOrZero(before) > 999` is the same test. For `lost` it checks `povCpOrZero > 999` then `> 700`.

Note on `sequenceOf` `lost`: lila's three cases are `(Mate(p>0), Cp)`, `(Mate(p>0), Mate(n<0))` and `(Mate(p>0), mated)`; a slower mate `(Mate(p>0), Mate(n>0))` and `MateGiven` give none. The expression above is exactly that.

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/advice.test.ts`
Expected: PASS. If a boundary case fails, recompute `winningChances` for that input in the test comment and fix the test input, never the thresholds.

- [ ] **Step 5: Commit** (lead): `git add packages/chess/src/analysis/advice.ts packages/chess/src/analysis/advice.test.ts && git commit -m "feat(chess): Inaccuracy, Mistake and Blunder, as Lichess (#469)" -- packages/chess/src/analysis/advice.ts packages/chess/src/analysis/advice.test.ts`

---

### Task 3: Accuracy per side

**Files:**
- Create: `packages/chess/src/analysis/accuracy.ts`
- Test: `packages/chess/src/analysis/accuracy.test.ts`

- [ ] **Step 1: Write the failing test** (lila's `AccuracyPercentTest`, case for case)

```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gameAccuracy } from './accuracy';
import type { Score } from './score';

const INITIAL: Score = { kind: 'cp', cp: 15 }; // lila evals.legacyInitial
const cps = (values: readonly number[]): Score[] => [
  INITIAL,
  ...values.map((cp): Score => ({ kind: 'cp', cp })),
];
const repeat = (times: number, values: readonly number[]): number[] =>
  Array.from({ length: times }, () => values).flat();

function close(actual: number, expected: number, delta: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(delta);
}

describe('gameAccuracy (lila AccuracyPercentTest, White starts)', () => {
  it('is none for an empty game and for a single move', () => {
    expect(gameAccuracy('white', cps([]))).toBeNull();
    expect(gameAccuracy('white', cps([15]))).toBeNull();
  });
  const cases: readonly (readonly [string, number[], number, number, number, number])[] = [
    ['two good moves', [15, 15], 100, 1, 100, 1],
    ['white blunders on the first move', [-900, -900], 10, 5, 100, 1],
    ['black blunders on the first move', [15, 900], 100, 1, 10, 5],
    ['both blunder on the first move', [-900, 0], 10, 5, 10, 5],
    ['20 perfect moves', repeat(20, [15]), 100, 1, 100, 1],
    ['20 perfect moves and a white blunder', [...repeat(20, [15]), -900], 50, 5, 100, 1],
    ['21 perfect moves and a black blunder', [...repeat(21, [15]), 900], 100, 1, 50, 5],
    ['5 average moves each', repeat(5, [-50, 15]), 76, 8, 76, 8],
    ['50 average moves each', repeat(50, [-50, 15]), 76, 8, 76, 8],
    ['50 mediocre moves each', repeat(50, [-135, 15]), 54, 8, 54, 8],
    ['50 terrible moves each', repeat(50, [-435, 15]), 20, 8, 20, 8],
  ];
  it.each(cases)('%s', (_name, values, white, wDelta, black, bDelta) => {
    const accuracy = gameAccuracy('white', cps(values));
    expect(accuracy).not.toBeNull();
    close(accuracy?.white ?? -1, white, wDelta);
    close(accuracy?.black ?? -1, black, bDelta);
  });
});

describe('gameAccuracy (lila AccuracyPercentTest, Black starts)', () => {
  it('is none for an empty game and for a single move', () => {
    expect(gameAccuracy('black', cps([]))).toBeNull();
    expect(gameAccuracy('black', cps([15]))).toBeNull();
  });
  const cases: readonly (readonly [string, number[], number, number, number, number])[] = [
    ['two good moves', [15, 15], 100, 1, 100, 1],
    ['black blunders on the first move', [900, 900], 100, 1, 10, 5],
    ['white blunders on the first move', [15, -900], 10, 5, 100, 1],
    ['both blunder on the first move', [900, 0], 10, 5, 10, 5],
  ];
  it.each(cases)('%s', (_name, values, white, wDelta, black, bDelta) => {
    const accuracy = gameAccuracy('black', cps(values));
    close(accuracy?.white ?? -1, white, wDelta);
    close(accuracy?.black ?? -1, black, bDelta);
  });
});

describe('gameAccuracy, properties', () => {
  it('stays within 0 and 100', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -2000, max: 2000 }), { minLength: 2, maxLength: 120 }),
        (values) => {
          const accuracy = gameAccuracy('white', cps(values));
          for (const value of [accuracy?.white, accuracy?.black]) {
            if (value === undefined) continue;
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(100);
          }
        },
      ),
    );
  });
  it('is 100 for both sides when no move loses anything', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 80 }), (moves) => {
        const accuracy = gameAccuracy('white', cps(repeat(moves, [15])));
        expect(accuracy?.white).toBe(100);
        expect(accuracy?.black).toBe(100);
      }),
    );
  });
});
```

Note: "is 100 ... when no move loses anything": lila adds a +1 uncertainty bonus then caps at 100, and a move with no loss is exactly 100, so both means are exactly 100.

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/accuracy.test.ts`
Expected: FAIL, cannot resolve `./accuracy`.

- [ ] **Step 3: Implement**

```ts
// Accuracy per side, ported from lila
// modules/analyse/src/main/AccuracyPercent.scala at f8b5c977
// (fromWinPercents, gameAccuracy: a mean of the volatility-weighted mean
// and the harmonic mean) and scalalib Maths.scala at d5eceb91. R-287.
import type { Side } from './advice';
import { winPercent, type Score } from './score';

export interface Accuracy {
  readonly white: number;
  readonly black: number;
}

/** One move's accuracy from the mover's win % before and after it. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw =
    103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) -
    3.166924740191411;
  return Math.min(100, Math.max(0, raw + 1)); // lila's uncertainty bonus
}

/** Population standard deviation (scalalib Maths.standardDeviation). */
function deviation(values: readonly number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance =
    values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Scala's `sliding(size)`: one window of all when the list is shorter. */
function sliding<T>(values: readonly T[], size: number): T[][] {
  if (values.length <= size) return [[...values]];
  return Array.from({ length: values.length - size + 1 }, (_, i) =>
    values.slice(i, i + size),
  );
}

/** The weight of each move: its window's volatility, within 0.5 and 12. */
function weightsOf(wins: readonly number[]): number[] {
  const size = Math.min(8, Math.max(2, Math.floor((wins.length - 1) / 10)));
  const lead = Math.max(0, Math.min(size, wins.length) - 2);
  const windows = [
    ...Array.from({ length: lead }, () => wins.slice(0, size)),
    ...sliding(wins, size),
  ];
  return windows.map((w) => Math.min(12, Math.max(0.5, deviation(w))));
}

interface Weighted {
  readonly side: Side;
  readonly accuracy: number;
  readonly weight: number;
}

function sideAccuracy(moves: readonly Weighted[], side: Side): number | null {
  const own = moves.filter((m) => m.side === side);
  if (own.length === 0) return null;
  const weight = own.reduce((sum, m) => sum + m.weight, 0);
  const weighted = own.reduce((sum, m) => sum + m.accuracy * m.weight, 0) / weight;
  const harmonic =
    own.length / own.reduce((sum, m) => sum + 1 / Math.max(1, m.accuracy), 0);
  return (weighted + harmonic) / 2;
}

/**
 * Each side's accuracy, 0..100, from the evaluation of every position of
 * the game including the first (White's side); null until both sides
 * have moved.
 */
export function gameAccuracy(
  start: Side,
  scores: readonly Score[],
): Accuracy | null {
  const wins = scores.map(winPercent);
  const weights = weightsOf(wins);
  const moves: Weighted[] = wins.slice(1).map((after, i) => {
    const before = wins[i] ?? after;
    const side: Side = (i % 2 === 0) === (start === 'white') ? 'white' : 'black';
    const accuracy =
      side === 'white'
        ? moveAccuracy(before, after)
        : moveAccuracy(after, before);
    return { side, accuracy, weight: weights[i] ?? 0.5 };
  });
  const white = sideAccuracy(moves, 'white');
  const black = sideAccuracy(moves, 'black');
  return white === null || black === null ? null : { white, black };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/accuracy.test.ts`
Expected: PASS, all lila cases within their deltas.

- [ ] **Step 5: Commit** (lead): `git add packages/chess/src/analysis/accuracy.ts packages/chess/src/analysis/accuracy.test.ts && git commit -m "feat(chess): accuracy per side, as Lichess (#469)" -- packages/chess/src/analysis/accuracy.ts packages/chess/src/analysis/accuracy.test.ts`

---

### Task 4: An engine line as SAN

**Files:**
- Create: `packages/chess/src/analysis/uci-line.ts`
- Test: `packages/chess/src/analysis/uci-line.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { uciLineToSan } from './uci-line';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('uciLineToSan', () => {
  it('writes an engine line in SAN', () => {
    expect(uciLineToSan(START, ['g1f3', 'd7d5', 'c2c4'])).toEqual([
      'Nf3',
      'd5',
      'c4',
    ]);
  });
  it('promotes with the piece the line names', () => {
    const fen = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    expect(uciLineToSan(fen, ['a7a8n'])).toEqual(['a8=N']);
  });
  it('stops at the first move that is not legal', () => {
    expect(uciLineToSan(START, ['e2e4', 'e2e4', 'e7e5'])).toEqual(['e4']);
  });
  it('is empty for an empty line', () => {
    expect(uciLineToSan(START, [])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/uci-line.test.ts`
Expected: FAIL, cannot resolve `./uci-line`.

- [ ] **Step 3: Implement**

```ts
import { Chess } from 'chess.js';

const UCI_MOVE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

/**
 * An engine's line from `fen` (UCI long algebraic: e2e4, a7a8q) in SAN,
 * up to the first move that is malformed or not legal there.
 */
export function uciLineToSan(fen: string, uci: readonly string[]): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (const move of uci) {
    const parts = UCI_MOVE.exec(move);
    if (parts === null) break;
    const [, from = '', to = '', promotion] = parts;
    try {
      san.push(chess.move({ from, to, promotion }).san);
    } catch {
      break; // chess.js throws on an illegal move: the line ends here
    }
  }
  return san;
}
```

(The `catch` ends the line on purpose and is not a swallowed error: an engine line past a move that the board refuses is meaningless. Write the comment exactly as above so the reason is on the line.)

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/uci-line.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit** (lead): `git add packages/chess/src/analysis/uci-line.ts packages/chess/src/analysis/uci-line.test.ts && git commit -m "feat(chess): an engine line in SAN (#469)" -- packages/chess/src/analysis/uci-line.ts packages/chess/src/analysis/uci-line.test.ts`

---

### Task 5: The game's analysis

**Files:**
- Create: `packages/chess/src/analysis/game-analysis.ts`
- Test: `packages/chess/src/analysis/game-analysis.test.ts`
- Modify: `packages/chess/src/index.ts` (append exports)

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { gamePositions } from '../pgn/game-positions';
import {
  analyseGame,
  ENGINE_NODES_PER_POSITION,
  terminalScore,
  type PositionEvaluation,
} from './game-analysis';

const cp = (value: number, best: string[] = []): PositionEvaluation => ({
  score: { kind: 'cp', cp: value },
  best,
});
const FENS = gamePositions(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']).map(
  (p) => p.fen,
);

describe('terminalScore', () => {
  it('scores a checkmate as won for the side that mated', () => {
    expect(terminalScore(FENS[7] ?? '')).toEqual({ kind: 'won', winner: 'white' });
  });
  it('scores a stalemate and bare kings as equal', () => {
    expect(terminalScore('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toEqual({ kind: 'cp', cp: 0 });
    expect(terminalScore('8/8/4k3/8/8/4K3/8/8 w - - 0 1')).toEqual({ kind: 'cp', cp: 0 });
  });
  it('leaves a position still in play to the engine', () => {
    expect(terminalScore(FENS[0] ?? '')).toBeNull();
  });
});

describe('analyseGame', () => {
  const evaluations: PositionEvaluation[] = [
    cp(20, ['e2e4']),
    cp(30, ['g8f6']),
    cp(25, ['g1f3']),
    cp(0, ['b8c6']),
    cp(10, ['d2d4']),
    cp(10, ['g7g6', 'h5f3']), // before 3... Nf6: g6 was best
    { score: { kind: 'mate', moves: 1 }, best: ['h5f7'] },
    { score: { kind: 'won', winner: 'white' }, best: [] },
  ];

  it('labels each move and names the better move for a labelled one', () => {
    const analysis = analyseGame(FENS, evaluations);
    const nf6 = analysis.moves[6];
    expect(nf6?.label).toBe('blunder');
    expect(nf6?.best).toEqual({
      san: ['g6', 'Qf3'],
      from: 'g7',
      to: 'g6',
      score: { kind: 'cp', cp: 10 },
    });
    expect(analysis.moves[1]?.label).toBeNull();
    expect(analysis.moves[1]?.best).toBeNull();
  });

  it('keeps each position's score; the start has no move', () => {
    const analysis = analyseGame(FENS, evaluations);
    expect(analysis.moves[0]).toEqual({
      score: { kind: 'cp', cp: 20 },
      label: null,
      best: null,
    });
    expect(analysis.moves[7]?.score).toEqual({ kind: 'won', winner: 'white' });
  });

  it('counts the labels per side and gives the accuracy once complete', () => {
    const analysis = analyseGame(FENS, evaluations);
    expect(analysis.summary?.black.blunder).toBe(1);
    expect(analysis.summary?.white).toEqual({
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
      accuracy: expect.any(Number) as number,
    });
  });

  it('analyses only what is evaluated so far and has no summary yet', () => {
    const analysis = analyseGame(FENS, evaluations.slice(0, 3));
    expect(analysis.moves).toHaveLength(3);
    expect(analysis.summary).toBeNull();
  });

  it('has a positive node budget', () => {
    expect(ENGINE_NODES_PER_POSITION).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis/game-analysis.test.ts`
Expected: FAIL, cannot resolve `./game-analysis`.

- [ ] **Step 3: Implement**

```ts
import { Chess } from 'chess.js';
import { gameAccuracy } from './accuracy';
import { adviceOf, type MoveLabel, type Side } from './advice';
import type { Score } from './score';
import { uciLineToSan } from './uci-line';

/**
 * Nodes the engine searches per position (R-288): about depth 16-18 for
 * Stockfish 19 lite. Calibrated in #469 task 11 so a 40-move game takes
 * 30-60 s on a recent laptop and 1-2 min on a mid-range phone; a fixed
 * count on one thread gives every device the same analysis.
 */
export const ENGINE_NODES_PER_POSITION = 400_000;

/** One position as the engine saw it: its score and its best line (UCI). */
export interface PositionEvaluation {
  readonly score: Score;
  readonly best: readonly string[];
}

export interface BestMove {
  readonly san: readonly string[];
  readonly from: string;
  readonly to: string;
  readonly score: Score;
}

/** The position after a ply's move (ply 0: the start, no move). */
export interface MoveAnalysis {
  readonly score: Score;
  readonly label: MoveLabel | null;
  readonly best: BestMove | null;
}

export interface SideSummary {
  readonly inaccuracy: number;
  readonly mistake: number;
  readonly blunder: number;
  readonly accuracy: number;
}

export interface GameAnalysis {
  readonly moves: readonly MoveAnalysis[];
  readonly summary: { readonly white: SideSummary; readonly black: SideSummary } | null;
}

/** A game over on the board, scored without the engine; null when in play. */
export function terminalScore(fen: string): Score | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate())
    return { kind: 'won', winner: chess.turn() === 'w' ? 'black' : 'white' };
  if (chess.isStalemate() || chess.isInsufficientMaterial())
    return { kind: 'cp', cp: 0 };
  return null;
}

const moverOf = (fen: string): Side =>
  fen.split(' ')[1] === 'b' ? 'black' : 'white';

function bestMove(fen: string, evaluation: PositionEvaluation): BestMove | null {
  const [first] = evaluation.best;
  const san = uciLineToSan(fen, evaluation.best);
  if (first === undefined || san.length === 0) return null;
  return {
    san,
    from: first.slice(0, 2),
    to: first.slice(2, 4),
    score: evaluation.score,
  };
}

function moveAt(
  fens: readonly string[],
  evaluations: readonly PositionEvaluation[],
  ply: number,
): MoveAnalysis {
  const here = evaluations[ply];
  const before = evaluations[ply - 1];
  const fenBefore = fens[ply - 1];
  if (here === undefined) throw new RangeError(`no evaluation at ply ${String(ply)}`);
  if (before === undefined || fenBefore === undefined)
    return { score: here.score, label: null, best: null };
  const label = adviceOf(before.score, here.score, moverOf(fenBefore));
  return {
    score: here.score,
    label,
    best: label === null ? null : bestMove(fenBefore, before),
  };
}

function summaryOf(
  fens: readonly string[],
  moves: readonly MoveAnalysis[],
): GameAnalysis['summary'] {
  const accuracy = gameAccuracy(
    moverOf(fens[0] ?? ''),
    moves.map((m) => m.score),
  );
  if (accuracy === null) return null;
  const side = (who: Side): SideSummary => {
    const own = moves.filter(
      (_, ply) => ply > 0 && moverOf(fens[ply - 1] ?? '') === who,
    );
    const count = (label: MoveLabel): number =>
      own.filter((m) => m.label === label).length;
    return {
      inaccuracy: count('inaccuracy'),
      mistake: count('mistake'),
      blunder: count('blunder'),
      accuracy: Math.round(accuracy[who]),
    };
  };
  return { white: side('white'), black: side('black') };
}

/**
 * The analysis of a game from its positions (`fens`, the start first) and
 * the evaluations done so far, in order from the start. The summary comes
 * once every position is evaluated.
 */
export function analyseGame(
  fens: readonly string[],
  evaluations: readonly PositionEvaluation[],
): GameAnalysis {
  const moves = evaluations.map((_, ply) => moveAt(fens, evaluations, ply));
  const complete = evaluations.length === fens.length && fens.length > 0;
  return { moves, summary: complete ? summaryOf(fens, moves) : null };
}
```

Append to `packages/chess/src/index.ts`:

```ts
export {
  fromSideToMove,
  winPercent,
  type MoverScore,
  type Score,
} from './analysis/score';
export { type MoveLabel } from './analysis/advice';
export {
  analyseGame,
  ENGINE_NODES_PER_POSITION,
  terminalScore,
  type BestMove,
  type GameAnalysis,
  type MoveAnalysis,
  type PositionEvaluation,
  type SideSummary,
} from './analysis/game-analysis';
```

(Export only what `apps/web` imports; `adviceOf`, `gameAccuracy`, `uciLineToSan` stay internal to the package, so knip and #453 stay clean.)

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm --filter @mychess/chess exec vitest run src/analysis`
Expected: PASS, all five analysis test files.

- [ ] **Step 5: Static gate and commit** (lead):

```bash
node quality/gate.mjs check --static && pnpm --filter @mychess/chess exec vitest run && git add packages/chess/src/analysis packages/chess/src/index.ts && git commit -m "feat(chess): a game's analysis from its evaluations (#469)" -- packages/chess/src/analysis packages/chess/src/index.ts
```

Expected: static gate PASSED, chess tests PASS. (knip may flag the new exports as unused until Task 9 imports them; if it does, commit Tasks 5 and 9 together instead.)

---

### Task 6: Vendor the engine

Depends on Task 0.

**Files:**
- Create: `apps/web/public/engine/stockfish-19.0.1/stockfish-19-lite-single.js`
- Create: `apps/web/public/engine/stockfish-19.0.1/stockfish-19-lite-single.wasm`
- Create: `apps/web/public/engine/stockfish-19.0.1/Copying.txt`
- Create: `apps/web/public/engine/stockfish-19.0.1/SOURCE.md`
- Modify: `.gitattributes`, `.prettierignore`, `apps/web/next.config.ts`
- Test: `apps/web/test/feature/security-headers.test.ts`

- [ ] **Step 1: Fetch the release unmodified and check its integrity**

```bash
mkdir -p "$SCRATCH/sf" && cd "$SCRATCH/sf"
npm pack stockfish@19.0.1 --silent
npm view stockfish@19.0.1 dist.integrity
node -e 'const c=require("crypto"),f=require("fs");console.log("sha512-"+c.createHash("sha512").update(f.readFileSync("stockfish-19.0.1.tgz")).digest("base64"))'
```

Expected: both lines print the same `sha512-...` value. If not, stop and report.

```bash
tar -xzf stockfish-19.0.1.tgz package/bin/stockfish-19-lite-single.js package/bin/stockfish-19-lite-single.wasm package/Copying.txt
dest=/Users/t.konovalovas/Repositories/personal/mychess/apps/web/public/engine/stockfish-19.0.1
mkdir -p "$dest" && cp package/bin/stockfish-19-lite-single.js package/bin/stockfish-19-lite-single.wasm package/Copying.txt "$dest/"
shasum -a 256 "$dest"/stockfish-19-lite-single.*
```

(If `package/Copying.txt` is not in the tarball, list it with `tar -tzf` and take the licence file it ships, whatever its name; Stockfish's licence is GPLv3.) `$SCRATCH` is the session scratchpad.

- [ ] **Step 2: Write `SOURCE.md`** with the two sha256 values from step 1:

```md
# Stockfish.js 19.0.1, lite single-threaded (vendored, unmodified)

- From the npm package `stockfish@19.0.1` (`dist.integrity` checked), files
  `bin/stockfish-19-lite-single.js` and `.wasm`.
- Source: https://github.com/nmrugg/stockfish.js/tree/v19.0.1 and
  https://github.com/official-stockfish/Stockfish
- Licence: GPLv3, `Copying.txt` here. Served unmodified to the browser for
  game analysis (ADR 0011, R-286).
- sha256: `<js sha256>` stockfish-19-lite-single.js,
  `<wasm sha256>` stockfish-19-lite-single.wasm

To update: fetch the new version the same way into a new folder named for
it, change `ENGINE_URL` in `apps/web/src/app/engine/stockfish-engine.ts`,
delete the old folder.
```

- [ ] **Step 3: Keep the files out of formatting and diffs**

Append to `.gitattributes`:

```
*.wasm binary
apps/web/public/engine/** -diff linguist-vendored
```

Append to `.prettierignore`:

```
# Stockfish.js, vendored unmodified (ADR 0011).
apps/web/public/engine/
```

- [ ] **Step 4: Write the failing header test** in `apps/web/test/feature/security-headers.test.ts`, a new `it` beside the existing ones (follow how that file reads `next.config.ts`'s `headers()`; it already asserts the `/:path*` entry):

```ts
  it('caches the versioned engine files for a year, unchanging', async () => {
    const entries = await config.headers?.();
    const engine = entries?.find((e) => e.source === '/engine/:path*');
    expect(engine?.headers).toEqual([
      { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
    ]);
  });
```

Run: `cd apps/web && pnpm exec vitest run --config vitest.feature.config.ts test/feature/security-headers.test.ts`
Expected: FAIL, `engine` is undefined. (If the file names its config import differently than `config`, use its name.)

- [ ] **Step 5: Add the header** in `apps/web/next.config.ts`, inside `headers()` after the `/games/opponents` entry:

```ts
      // The engine (ADR 0011): each version has its own folder, so a file
      // never changes under its address.
      {
        source: '/engine/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
```

Run the test again. Expected: PASS.

- [ ] **Step 6: Gate and commit** (lead):

```bash
node quality/gate.mjs check --static && git add .gitattributes .prettierignore apps/web/public/engine apps/web/next.config.ts apps/web/test/feature/security-headers.test.ts && git commit -m "feat(web): vendor Stockfish 19.0.1 lite single-threaded, cached by version (#469)" -- .gitattributes .prettierignore apps/web/public/engine apps/web/next.config.ts apps/web/test/feature/security-headers.test.ts
```

Expected: static gate PASSED (format and lint ignore the engine folder).

---

### Task 7: Reading Stockfish's UCI output

**Files:**
- Create: `apps/web/src/app/engine/engine.ts`
- Create: `apps/web/src/app/engine/uci.ts`
- Test: `apps/web/src/app/engine/uci.test.ts`

- [ ] **Step 1: Write `engine.ts`** (types only, no test of its own)

```ts
import type { Score } from '@mychess/chess';

/** A position's evaluation from White's side, with the engine's best line (UCI). */
export interface EngineEvaluation {
  readonly score: Score;
  readonly pv: readonly string[];
}

/** A chess engine the analysis can ask, one position at a time. */
export interface Engine {
  evaluate(fen: string, nodes: number): Promise<EngineEvaluation>;
  dispose(): void;
}
```

- [ ] **Step 2: Write the failing test** (`uci.test.ts`, lines recorded from Stockfish 19 lite)

```ts
import { describe, expect, it } from 'vitest';
import { parseInfo, parseBestMove } from './uci';

describe('parseInfo', () => {
  it('reads a centipawn score and the line', () => {
    expect(
      parseInfo(
        'info depth 14 seldepth 18 multipv 1 score cp 34 nodes 98123 nps 812000 hashfull 21 time 120 pv e2e4 e7e5 g1f3',
      ),
    ).toEqual({ score: { kind: 'cp', cp: 34 }, pv: ['e2e4', 'e7e5', 'g1f3'] });
  });
  it('reads a mate score', () => {
    expect(parseInfo('info depth 9 score mate -3 nodes 5000 pv h5f7')).toEqual({
      score: { kind: 'mate', moves: -3 },
      pv: ['h5f7'],
    });
  });
  it('skips a bound, a line with no score and other output', () => {
    expect(parseInfo('info depth 12 score cp 50 lowerbound nodes 1 pv e2e4')).toBeNull();
    expect(parseInfo('info depth 12 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('reads the best move, or none', () => {
    expect(parseBestMove('bestmove g1f3 ponder d7d5')).toBe('g1f3');
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/engine/uci.test.ts`
Expected: FAIL, cannot resolve `./uci`.

- [ ] **Step 4: Implement `uci.ts`**

```ts
import type { MoverScore } from '@mychess/chess';

const SCORE = /\bscore (cp|mate) (-?\d+)(?: (lowerbound|upperbound))?/;
const PV = /\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]? ?)+)$/;

/** An `info` line's score (from the side to move) and line; null for any other. */
export function parseInfo(
  line: string,
): { readonly score: MoverScore; readonly pv: readonly string[] } | null {
  if (!line.startsWith('info ')) return null;
  const score = SCORE.exec(line);
  const pv = PV.exec(line);
  if (score === null || pv === null || score[3] !== undefined) return null;
  const value = Number(score[2]);
  return {
    score:
      score[1] === 'cp' ? { kind: 'cp', cp: value } : { kind: 'mate', moves: value },
    pv: (pv[1] ?? '').trim().split(' '),
  };
}

/**
 * A `bestmove` line's move, null for `(none)` (no legal move), undefined
 * for any other line.
 */
export function parseBestMove(line: string): string | null | undefined {
  if (!line.startsWith('bestmove ')) return undefined;
  const move = line.split(' ')[1] ?? '(none)';
  return move === '(none)' ? null : move;
}
```

- [ ] **Step 5: Run it to see it pass**, then commit (lead):

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/engine/uci.test.ts`
Expected: PASS.

`git add apps/web/src/app/engine && git commit -m "feat(web): read Stockfish's UCI output (#469)" -- apps/web/src/app/engine`

---

### Task 8: The Stockfish engine over a worker

**Files:**
- Create: `apps/web/src/app/engine/stockfish-engine.ts`
- Test: `apps/web/src/app/engine/stockfish-engine.test.ts`

- [ ] **Step 1: Write the failing test** with a fake worker

```ts
import { describe, expect, it } from 'vitest';
import { createStockfishEngine, type WorkerLike } from './stockfish-engine';

/** A worker that answers each command with scripted lines. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: string[] = [];
  terminated = false;
  constructor(private readonly answers: Record<string, readonly string[]>) {}
  postMessage(command: string): void {
    this.sent.push(command);
    const key = command.startsWith('go ') ? 'go' : command;
    for (const line of this.answers[key] ?? [])
      queueMicrotask(() => this.onmessage?.({ data: line }));
  }
  terminate(): void {
    this.terminated = true;
  }
}

const READY = { uci: ['uciok'], isready: ['readyok'] };
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('createStockfishEngine', () => {
  it('evaluates a position with a node budget, from White's side', async () => {
    const worker = new FakeWorker({
      ...READY,
      go: [
        'info depth 10 score cp 20 nodes 100 pv e7e5',
        'info depth 12 score cp 25 nodes 400000 pv c7c5 g1f3',
        'bestmove c7c5 ponder g1f3',
      ],
    });
    const engine = createStockfishEngine(worker);
    await expect(engine.evaluate(BLACK_TO_MOVE, 400_000)).resolves.toEqual({
      score: { kind: 'cp', cp: -25 },
      pv: ['c7c5', 'g1f3'],
    });
    expect(worker.sent).toEqual([
      'uci',
      'isready',
      `position fen ${BLACK_TO_MOVE}`,
      'go nodes 400000',
    ]);
  });

  it('asks one position at a time, in order', async () => {
    const worker = new FakeWorker({
      ...READY,
      go: ['info depth 5 score cp 10 nodes 9 pv e2e4', 'bestmove e2e4'],
    });
    const engine = createStockfishEngine(worker);
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const both = await Promise.all([
      engine.evaluate(start, 10),
      engine.evaluate(start, 10),
    ]);
    expect(both.map((e) => e.score)).toEqual([
      { kind: 'cp', cp: 10 },
      { kind: 'cp', cp: 10 },
    ]);
    expect(worker.sent.filter((c) => c.startsWith('go '))).toHaveLength(2);
  });

  it('fails every waiting evaluation when the worker fails', async () => {
    const worker = new FakeWorker(READY);
    const engine = createStockfishEngine(worker);
    const pending = engine.evaluate(BLACK_TO_MOVE, 10);
    worker.onerror?.(new Event('error'));
    await expect(pending).rejects.toThrow('engine failed');
  });

  it('fails when the search ends without a score', async () => {
    const worker = new FakeWorker({ ...READY, go: ['bestmove (none)'] });
    const engine = createStockfishEngine(worker);
    await expect(engine.evaluate(BLACK_TO_MOVE, 10)).rejects.toThrow(
      'engine gave no score',
    );
  });

  it('ends the worker when disposed', () => {
    const worker = new FakeWorker(READY);
    createStockfishEngine(worker).dispose();
    expect(worker.terminated).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/engine/stockfish-engine.test.ts`
Expected: FAIL, cannot resolve `./stockfish-engine`.

- [ ] **Step 3: Implement**

```ts
import { fromSideToMove, type MoverScore } from '@mychess/chess';
import { z } from 'zod';
import type { Engine, EngineEvaluation } from './engine';
import { parseBestMove, parseInfo } from './uci';

/** The engine files (ADR 0011): versioned, served from this site. */
export const ENGINE_URL =
  '/engine/stockfish-19.0.1/stockfish-19-lite-single.js';

/** What the engine needs of a Web Worker. */
export interface WorkerLike {
  postMessage(command: string): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

const lineSchema = z.string();

interface Search {
  readonly turn: 'w' | 'b';
  last: { readonly score: MoverScore; readonly pv: readonly string[] } | null;
  readonly resolve: (evaluation: EngineEvaluation) => void;
  readonly reject: (error: Error) => void;
}

/**
 * Stockfish over UCI in `worker` (R-286): one search at a time, each with
 * a fixed node budget; scores come back from White's side.
 */
export function createStockfishEngine(worker: WorkerLike): Engine {
  let chain: Promise<unknown> = Promise.resolve();
  let search: Search | null = null;
  let failure: Error | null = null;
  let ready: () => void = () => undefined;
  const isReady = new Promise<void>((resolve) => {
    ready = resolve;
  });

  function finish(): void {
    const done = search;
    search = null;
    if (done === null) return;
    if (done.last === null) done.reject(new Error('engine gave no score'));
    else done.resolve({ score: fromSideToMove(done.last.score, done.turn), pv: done.last.pv });
  }

  worker.onmessage = (event) => {
    const line = lineSchema.parse(event.data);
    if (line === 'readyok') ready();
    const info = parseInfo(line);
    if (info !== null && search !== null) search.last = info;
    if (parseBestMove(line) !== undefined) finish();
  };
  worker.onerror = () => {
    failure = new Error('engine failed');
    search?.reject(failure);
    search = null;
    ready(); // a search still waiting for readyok reaches the failure
  };
  worker.postMessage('uci');
  worker.postMessage('isready');

  async function run(fen: string, nodes: number): Promise<EngineEvaluation> {
    await isReady;
    if (failure !== null) throw failure;
    return new Promise((resolve, reject) => {
      search = { turn: fen.split(' ')[1] === 'b' ? 'b' : 'w', last: null, resolve, reject };
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go nodes ${String(nodes)}`);
    });
  }

  return {
    evaluate(fen, nodes) {
      const next = chain.then(() => run(fen, nodes));
      chain = next.catch(() => undefined);
      return next;
    },
    dispose() {
      worker.terminate();
    },
  };
}

/** The real engine: a Web Worker on the vendored file. */
export function openStockfish(): Engine {
  return createStockfishEngine(new Worker(ENGINE_URL));
}
```

`openStockfish` is browser-only glue covered by the E2E journey (Task 11). If coverage of this file falls under the threshold, move `openStockfish` into its own two-line file `apps/web/src/app/engine/open-stockfish.ts` and test that it constructs a worker on `ENGINE_URL` with a stubbed global `Worker` (`vi.stubGlobal('Worker', class { constructor(public url: string) {} ... })`).

- [ ] **Step 4: Run it to see it pass**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts src/app/engine`
Expected: PASS.

- [ ] **Step 5: Commit** (lead): `node quality/gate.mjs check --static && git add apps/web/src/app/engine && git commit -m "feat(web): Stockfish over UCI in a worker, one position at a time (#469)" -- apps/web/src/app/engine`

---

### Task 9: The analysis run

**Files:**
- Create: `apps/web/src/app/games/[id]/analysis-run.ts`
- Create: `apps/web/src/app/games/[id]/use-game-analysis.ts`
- Test: `apps/web/src/app/games/[id]/analysis-run.test.ts`
- Test: `apps/web/src/app/games/[id]/use-game-analysis.test.tsx`

- [ ] **Step 1: Write the failing reducer test**

```ts
import { describe, expect, it } from 'vitest';
import { IDLE, runReducer } from './analysis-run';

const EVAL = { score: { kind: 'cp', cp: 10 } as const, best: ['e2e4'] };

describe('runReducer', () => {
  it('starts, collects evaluations in order and ends done', () => {
    let state = runReducer(IDLE, { type: 'start' });
    expect(state.status).toBe('running');
    state = runReducer(state, { type: 'evaluated', evaluation: EVAL });
    state = runReducer(state, { type: 'finished' });
    expect(state).toEqual({ status: 'done', evaluations: [EVAL] });
  });
  it('keeps what is done when stopped, and continues from there', () => {
    let state = runReducer(IDLE, { type: 'start' });
    state = runReducer(state, { type: 'evaluated', evaluation: EVAL });
    state = runReducer(state, { type: 'stop' });
    expect(state).toEqual({ status: 'stopped', evaluations: [EVAL] });
    state = runReducer(state, { type: 'start' });
    expect(state).toEqual({ status: 'running', evaluations: [EVAL] });
  });
  it('ignores an evaluation that arrives after a stop', () => {
    const stopped = runReducer(runReducer(IDLE, { type: 'start' }), { type: 'stop' });
    expect(runReducer(stopped, { type: 'evaluated', evaluation: EVAL })).toBe(stopped);
  });
  it('fails keeping what is done; unsupported keeps nothing', () => {
    let state = runReducer(IDLE, { type: 'start' });
    state = runReducer(state, { type: 'evaluated', evaluation: EVAL });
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
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/analysis-run.test.ts'`
Expected: FAIL, cannot resolve.

- [ ] **Step 3: Implement `analysis-run.ts`**

```ts
import type { PositionEvaluation } from '@mychess/chess';

export type RunStatus =
  | 'idle'
  | 'running'
  | 'stopped'
  | 'failed'
  | 'done'
  | 'unsupported';

export interface RunState {
  readonly status: RunStatus;
  readonly evaluations: readonly PositionEvaluation[];
}

export type RunAction =
  | { readonly type: 'start' }
  | { readonly type: 'evaluated'; readonly evaluation: PositionEvaluation }
  | { readonly type: 'finished' }
  | { readonly type: 'stop' }
  | { readonly type: 'fail' }
  | { readonly type: 'unsupported' };

export const IDLE: RunState = { status: 'idle', evaluations: [] };

/** The analysis run (R-286): what is evaluated so far, and where it stands. */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case 'start':
      return { ...state, status: 'running' };
    case 'evaluated':
      return state.status === 'running'
        ? { ...state, evaluations: [...state.evaluations, action.evaluation] }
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
```

- [ ] **Step 4: Run it to see it pass.** Expected: PASS.

- [ ] **Step 5: Write the failing hook test** (`use-game-analysis.test.tsx`)

```tsx
import { gamePositions } from '@mychess/chess';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Engine } from '../../engine/engine';
import { useGameAnalysis } from './use-game-analysis';

const FENS = gamePositions(['e4', 'e5']).map((p) => p.fen);

function fakeEngine(): Engine & { asked: string[]; disposed: boolean } {
  const engine = {
    asked: [] as string[],
    disposed: false,
    evaluate: vi.fn((fen: string) => {
      engine.asked.push(fen);
      return Promise.resolve({ score: { kind: 'cp', cp: 10 } as const, pv: ['g1f3'] });
    }),
    dispose: () => {
      engine.disposed = true;
    },
  };
  return engine;
}

describe('useGameAnalysis', () => {
  it('evaluates every position in order and ends done', async () => {
    const engine = fakeEngine();
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(engine.asked).toEqual(FENS);
    expect(result.current.state.evaluations).toHaveLength(3);
  });

  it('scores a finished game without the engine', async () => {
    const mate = gamePositions(['f3', 'e5', 'g4', 'Qh4#']).map((p) => p.fen);
    const engine = fakeEngine();
    const { result } = renderHook(() => useGameAnalysis(mate, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('done');
    });
    expect(engine.asked).toHaveLength(4);
    expect(result.current.state.evaluations[4]?.score).toEqual({
      kind: 'won',
      winner: 'black',
    });
  });

  it('stops the engine on Stop and when the page goes', async () => {
    const engine = fakeEngine();
    const { result, unmount } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
      result.current.stop();
    });
    expect(result.current.state.status).toBe('stopped');
    expect(engine.disposed).toBe(true);
    unmount();
  });

  it('fails keeping what is done when the engine fails', async () => {
    const engine = fakeEngine();
    engine.evaluate.mockRejectedValueOnce(new Error('engine failed'));
    const { result } = renderHook(() => useGameAnalysis(FENS, () => engine));
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('failed');
    });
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
});
```

- [ ] **Step 6: Implement `use-game-analysis.ts`**

```ts
'use client';

import {
  ENGINE_NODES_PER_POSITION,
  terminalScore,
  type PositionEvaluation,
} from '@mychess/chess';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Engine } from '../../engine/engine';
import { IDLE, runReducer, type RunState } from './analysis-run';

async function evaluatePosition(
  engine: Engine,
  fen: string,
): Promise<PositionEvaluation> {
  const over = terminalScore(fen);
  if (over !== null) return { score: over, best: [] };
  const { score, pv } = await engine.evaluate(fen, ENGINE_NODES_PER_POSITION);
  return { score, best: pv };
}

/** The engine, or null where this browser cannot start one. */
function openEngine(open: () => Engine): Engine | null {
  try {
    return open();
  } catch {
    return null; // no WebAssembly or Worker: the panel says so (unsupported)
  }
}

/**
 * Runs the game's positions through an engine from where it stopped
 * (R-286). `open` makes the engine; the real one is `openStockfish`. A
 * position the game ends in is scored without it.
 */
export function useGameAnalysis(
  fens: readonly string[],
  open: () => Engine,
): { state: RunState; start: () => void; stop: () => void } {
  const [state, dispatch] = useReducer(runReducer, IDLE);
  const engine = useRef<Engine | null>(null);
  const evaluated = useRef(0);
  evaluated.current = state.evaluations.length;

  const release = useCallback((current: Engine) => {
    if (engine.current !== current) return;
    current.dispose();
    engine.current = null;
  }, []);

  const walk = useCallback(
    async (current: Engine, from: number): Promise<void> => {
      try {
        for (let ply = from; ply < fens.length; ply += 1) {
          const evaluation = await evaluatePosition(current, fens[ply] ?? '');
          if (engine.current !== current) return; // stopped or left
          dispatch({ type: 'evaluated', evaluation });
        }
        dispatch({ type: 'finished' });
      } catch {
        // A failed engine is a state the panel shows (Try again).
        if (engine.current === current) dispatch({ type: 'fail' });
      } finally {
        release(current);
      }
    },
    [fens, release],
  );

  const start = useCallback(() => {
    const current = openEngine(open);
    if (current === null) {
      dispatch({ type: 'unsupported' });
      return;
    }
    engine.current = current;
    dispatch({ type: 'start' });
    void walk(current, evaluated.current);
  }, [open, walk]);

  const stop = useCallback(() => {
    const current = engine.current;
    engine.current = null;
    current?.dispose();
    dispatch({ type: 'stop' });
  }, []);

  useEffect(
    () => () => {
      engine.current?.dispose();
      engine.current = null;
    },
    [],
  );
  return { state, start, stop };
}
```

The `catch` blocks turn a failure into a run state the panel shows (`unsupported`, `failed`); they are not swallowed errors. After Stop or unmount, `engine.current` no longer is the walking engine, so the loop returns without dispatching and `release` does nothing.

- [ ] **Step 7: Run both tests to see them pass**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/analysis-run.test.ts' 'src/app/games/[id]/use-game-analysis.test.tsx'`
Expected: PASS.

- [ ] **Step 8: Commit** (lead): `node quality/gate.mjs check --static && git add 'apps/web/src/app/games/[id]/analysis-run.ts' 'apps/web/src/app/games/[id]/analysis-run.test.ts' 'apps/web/src/app/games/[id]/use-game-analysis.ts' 'apps/web/src/app/games/[id]/use-game-analysis.test.tsx' && git commit -m "feat(web): run a game through the engine, stop and continue (#469)" -- 'apps/web/src/app/games/[id]'`

---

### Task 10: What the Player sees

**Files:**
- Create: `apps/web/src/app/games/[id]/eval-text.ts` (+ `eval-text.test.ts`)
- Create: `apps/web/src/app/games/[id]/eval-graph.tsx` (+ `eval-graph.test.tsx`)
- Create: `apps/web/src/app/games/[id]/best-move.tsx` (+ `best-move.test.tsx`)
- Create: `apps/web/src/app/games/[id]/analysis-panel.tsx` (+ `analysis-panel.test.tsx`)
- Modify: `apps/web/src/app/games/[id]/game-moves.tsx`, `game-viewer.tsx`, `game-viewer.test.tsx`
- Modify: `apps/web/src/app/tokens.css`, `apps/web/src/i18n/messages/en.json`

- [ ] **Step 1: Catalogue keys.** Add under `games.game` in `en.json`:

```json
    "analyse": "Analyse",
    "stop": "Stop",
    "continue": "Continue",
    "tryAgain": "Try again",
    "downloadNote": "The first analysis downloads the engine (about 2 MB) once.",
    "progress": "Analysing {done} of {total} moves",
    "unsupported": "This browser cannot run the engine, so the game cannot be analysed here.",
    "failed": "The engine stopped. The moves analysed so far are kept.",
    "graph": "Evaluation over the game",
    "credit": "Analysis by <engine>Stockfish</engine> (<licence>GPLv3</licence>)",
    "label": {
      "inaccuracy": "Inaccuracy",
      "mistake": "Mistake",
      "blunder": "Blunder"
    },
    "best": "{move}: {label}. Best was {best} ({eval}): {line}",
    "summary": {
      "title": "Analysis",
      "inaccuracies": "{count, plural, one {# inaccuracy} other {# inaccuracies}}",
      "mistakes": "{count, plural, one {# mistake} other {# mistakes}}",
      "blunders": "{count, plural, one {# blunder} other {# blunders}}",
      "accuracy": "Accuracy {accuracy}%"
    }
```

The side names come from the existing `games.filters.white` ("White") and `games.filters.black` ("Black"); "opens in a new tab" from the existing `fide.newTab`.

- [ ] **Step 2: Label colour tokens** (ux-designer owns the values and checks contrast against `--color-surface` in both themes, recording it in `docs/design/README.md`). Add to `tokens.css` after `--color-due-subtle`:

```css
  /* Game analysis labels (R-286): Lichess's hues, darkened in light and
     lightened in dark for 4.5:1 text on the surface. */
  --color-inaccuracy: light-dark(#1a6fa3, #7cc4f0);
  --color-mistake: light-dark(#9a5a00, #f0b44d);
  --color-blunder: light-dark(#b3261e, #ff8a80);
```

- [ ] **Step 3: `eval-text.ts`, test first**

Test:

```ts
import { describe, expect, it } from 'vitest';
import { evalText } from './eval-text';

describe('evalText', () => {
  it.each([
    [{ kind: 'cp', cp: 80 }, '+0.8'],
    [{ kind: 'cp', cp: -125 }, '-1.3'],
    [{ kind: 'cp', cp: 0 }, '0.0'],
    [{ kind: 'mate', moves: 3 }, '#3'],
    [{ kind: 'mate', moves: -2 }, '#-2'],
    [{ kind: 'won', winner: 'white' }, '1-0'],
    [{ kind: 'won', winner: 'black' }, '0-1'],
  ] as const)('writes %j as %s', (score, text) => {
    expect(evalText(score)).toBe(text);
  });
});
```

Implementation:

```ts
import type { Score } from '@mychess/chess';

/** A score as Lichess writes it, from White's side (R-287). */
export function evalText(score: Score): string {
  if (score.kind === 'mate') return `#${String(score.moves)}`;
  if (score.kind === 'won') return score.winner === 'white' ? '1-0' : '0-1';
  const pawns = (score.cp / 100).toFixed(1);
  return score.cp > 0 ? `+${pawns}` : pawns === '-0.0' ? '0.0' : pawns;
}
```

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]/eval-text.test.ts'` - FAIL first, then PASS.

- [ ] **Step 4: `eval-graph.tsx`, test first**

Test:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import { EvalGraph } from './eval-graph';

const SCORES = [
  { kind: 'cp', cp: 20 },
  { kind: 'cp', cp: 30 },
  { kind: 'cp', cp: -400 },
] as const;

function draw(onGoto = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <EvalGraph scores={SCORES} total={5} ply={1} onGoto={onGoto} />
    </NextIntlClientProvider>,
  );
  return onGoto;
}

describe('EvalGraph', () => {
  it('is an image named for what it shows', () => {
    draw();
    expect(screen.getByRole('img', { name: MESSAGES.games.game.graph })).toBeVisible();
  });
  it('jumps to the move pressed', () => {
    const onGoto = draw();
    fireEvent.click(screen.getByTestId('graph-ply-2'));
    expect(onGoto).toHaveBeenCalledWith(2);
  });
  it('has a target for every analysed position only', () => {
    draw();
    expect(screen.queryByTestId('graph-ply-3')).toBeNull();
  });
});
```

Implementation:

```tsx
'use client';

import { winPercent, type Score } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';

const WIDTH = 100;
const HEIGHT = 30;

/**
 * White's win % over the game (R-286): White above the middle, Black
 * below. Each analysed position is a column the Player can press to go
 * there. `total` is the number of positions, so the graph grows in place.
 */
export function EvalGraph({
  scores,
  total,
  ply,
  onGoto,
}: {
  readonly scores: readonly Score[];
  readonly total: number;
  readonly ply: number;
  readonly onGoto: (ply: number) => void;
}): JSX.Element {
  const t = useTranslations('games.game');
  const step = WIDTH / Math.max(1, total - 1);
  const y = (score: Score): number => HEIGHT - (winPercent(score) / 100) * HEIGHT;
  const points = scores.map((s, i) => `${String(i * step)},${String(y(s))}`).join(' ');
  return (
    <svg
      role="img"
      aria-label={t('graph')}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="none"
      className="h-20 w-full rounded-control bg-sunken"
    >
      <line x1={0} x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="stroke-border" strokeWidth={0.3} />
      <polyline points={points} fill="none" className="stroke-fg" strokeWidth={0.6} />
      <line x1={ply * step} x2={ply * step} y1={0} y2={HEIGHT} className="stroke-accent" strokeWidth={0.4} />
      {scores.map((_, i) => (
        <rect
          key={i}
          data-testid={`graph-ply-${String(i)}`}
          x={i * step - step / 2}
          y={0}
          width={step}
          height={HEIGHT}
          fill="transparent"
          onClick={() => {
            onGoto(i);
          }}
        />
      ))}
    </svg>
  );
}
```

(The graph is a pointer shortcut; the move list stays the keyboard and screen-reader way to jump, so the columns need no role of their own.)

Run the test: FAIL first, then PASS.

- [ ] **Step 5: Marks in the move list.** In `game-moves.tsx` add an optional prop and render it inside `MoveButton` after the move text:

```tsx
/** What the analysis says about a ply's move, when it is analysed. */
export interface MoveMark {
  readonly evalText: string;
  readonly label: MoveLabel | null;
}

const GLYPH: Record<MoveLabel, string> = {
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

const LABEL_CLASS: Record<MoveLabel, string> = {
  inaccuracy: 'text-inaccuracy',
  mistake: 'text-mistake',
  blunder: 'text-blunder',
};
```

`MoveButton` gets `mark?: MoveMark`; after `{moveText(ply, san)}` render:

```tsx
      {mark?.label != null && (
        <span className={`font-semibold ${current ? '' : LABEL_CLASS[mark.label]}`}>
          {GLYPH[mark.label]}
        </span>
      )}
      {mark !== undefined && (
        <span className={`ms-1 text-xs ${current ? '' : 'text-fg-muted'}`}>
          {mark.evalText}
        </span>
      )}
```

`GameMoves` gets `marks?: readonly (MoveMark | undefined)[]` and passes `mark={marks?.[index]}`. Import `type MoveLabel` from `@mychess/chess`. Add to `game-viewer.test.tsx` (Step 8) the assertions that a labelled move shows its glyph and eval; an unanalysed one shows neither.

- [ ] **Step 6: `best-move.tsx`, test first.** It returns both the text line and the arrow:

```tsx
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { MoveAnalysis } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { isKey } from '../../board/squares';
import { moveText } from './game-moves';
import { evalText } from './eval-text';

/** The arrow of the better move for the move after `ply`, if it was labelled. */
export function bestArrow(next: MoveAnalysis | undefined): DrawShape[] {
  const best = next?.best;
  if (best == null || !isKey(best.from) || !isKey(best.to)) return [];
  return [{ orig: best.from, dest: best.to, brush: 'green' }];
}

/** "3... Nf6: Blunder. Best was g6 (+0.1): g6 Qf3" for the move after `ply`. */
export function BestMoveLine({
  ply,
  san,
  next,
}: {
  readonly ply: number;
  readonly san: string | null;
  readonly next: MoveAnalysis | undefined;
}): JSX.Element | null {
  const t = useTranslations('games.game');
  const best = next?.best;
  if (next?.label == null || best == null || san === null) return null;
  return (
    <p className="text-fg-muted">
      {t('best', {
        move: moveText(ply + 1, san),
        label: t(`label.${next.label}`),
        best: best.san[0] ?? '',
        eval: evalText(best.score),
        line: best.san.join(' '),
      })}
    </p>
  );
}
```

Tests (`best-move.test.tsx`): `bestArrow` returns `[{ orig: 'g7', dest: 'g6', brush: 'green' }]` for a labelled analysis and `[]` for an unlabelled or missing one; `BestMoveLine` renders the formatted text for a blunder and nothing for an unlabelled move. `san` is the SAN of the move *after* `ply` (the viewer passes `positions[ply + 1]?.san ?? null`). Check `brush: 'green'` exists in the board's brushes (see `apps/web/src/app/board/board-config.test.ts`, which already uses it).

- [ ] **Step 7: `analysis-panel.tsx`, test first.**

Test (`analysis-panel.test.tsx`):

```tsx
import type { SideSummary } from '@mychess/chess';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/catalogue';
import type { RunStatus } from './analysis-run';
import { AnalysisPanel } from './analysis-panel';

const g = MESSAGES.games.game;
const WHITE: SideSummary = { inaccuracy: 0, mistake: 1, blunder: 0, accuracy: 87 };
const BLACK: SideSummary = { inaccuracy: 2, mistake: 0, blunder: 1, accuracy: 61 };

function panel(status: RunStatus, summary: { white: SideSummary; black: SideSummary } | null = null) {
  const onStart = vi.fn();
  const onStop = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <AnalysisPanel status={status} done={3} total={10} summary={summary} onStart={onStart} onStop={onStop} />
    </NextIntlClientProvider>,
  );
  return { onStart, onStop };
}
const button = (name: string) => screen.getByRole('button', { name, exact: true });

describe('AnalysisPanel', () => {
  it('offers Analyse with the download note before a run', () => {
    const { onStart } = panel('idle');
    expect(screen.getByText(g.downloadNote)).toBeVisible();
    fireEvent.click(button(g.analyse));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('shows the progress and Stop while running', () => {
    const { onStop } = panel('running');
    expect(screen.getByRole('status')).toHaveTextContent('Analysing 3 of 10 moves');
    fireEvent.click(button(g.stop));
    expect(onStop).toHaveBeenCalledOnce();
  });
  it('offers Continue once stopped', () => {
    const { onStart } = panel('stopped');
    fireEvent.click(button(g.continue));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('says the engine stopped and offers Try again after a failure', () => {
    const { onStart } = panel('failed');
    expect(screen.getByText(g.failed)).toBeVisible();
    fireEvent.click(button(g.tryAgain));
    expect(onStart).toHaveBeenCalledOnce();
  });
  it('says the browser cannot run the engine, with no button', () => {
    panel('unsupported');
    expect(screen.getByText(g.unsupported)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('sums up each side once done', () => {
    panel('done', { white: WHITE, black: BLACK });
    const white = screen.getByRole('group', { name: MESSAGES.games.filters.white });
    const black = screen.getByRole('group', { name: MESSAGES.games.filters.black });
    expect(white).toHaveTextContent('Accuracy 87%');
    expect(white).toHaveTextContent('1 mistake');
    expect(black).toHaveTextContent('1 blunder');
    expect(black).toHaveTextContent('2 inaccuracies');
  });
  it('credits Stockfish with its licence once a run has started', () => {
    panel('running');
    expect(screen.getByRole('link', { name: /GPLv3/ })).toHaveAttribute(
      'href',
      '/engine/stockfish-19.0.1/Copying.txt',
    );
  });
});
```

Implementation:

```tsx
'use client';

import type { SideSummary } from '@mychess/chess';
import { useTranslations } from 'next-intl';
import type { JSX, ReactNode } from 'react';
import { SECONDARY_BUTTON } from '../../buttons';
import type { RunStatus } from './analysis-run';

const ENGINE_SOURCE = 'https://github.com/nmrugg/stockfish.js';
const ENGINE_LICENCE = '/engine/stockfish-19.0.1/Copying.txt';

type Summary = { readonly white: SideSummary; readonly black: SideSummary };

function NewTabLink({ href, children }: { readonly href: string; readonly children: ReactNode }): JSX.Element {
  const t = useTranslations('fide');
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline">
      {children}
      <span className="sr-only"> {t('newTab')}</span>
    </a>
  );
}

function SideCard({ name, summary }: { readonly name: string; readonly summary: SideSummary }): JSX.Element {
  const t = useTranslations('games.game.summary');
  return (
    <div role="group" aria-label={name} className="flex flex-col gap-1">
      <p className="font-semibold">{name}</p>
      <p>{t('accuracy', { accuracy: summary.accuracy })}</p>
      <p className="text-inaccuracy">{t('inaccuracies', { count: summary.inaccuracy })}</p>
      <p className="text-mistake">{t('mistakes', { count: summary.mistake })}</p>
      <p className="text-blunder">{t('blunders', { count: summary.blunder })}</p>
    </div>
  );
}

function Action({ label, onPress }: { readonly label: string; readonly onPress: () => void }): JSX.Element {
  return (
    <button type="button" onClick={onPress} className={SECONDARY_BUTTON}>
      {label}
    </button>
  );
}

const ACTION: Partial<Record<RunStatus, 'analyse' | 'stop' | 'continue' | 'tryAgain'>> = {
  idle: 'analyse',
  running: 'stop',
  stopped: 'continue',
  failed: 'tryAgain',
};

/**
 * Analyse and its run (R-286): the button for where the run stands, the
 * progress, what went wrong, each side's summary once done, and the
 * engine's credit.
 */
export function AnalysisPanel({
  status,
  done,
  total,
  summary,
  onStart,
  onStop,
}: {
  readonly status: RunStatus;
  readonly done: number;
  readonly total: number;
  readonly summary: Summary | null;
  readonly onStart: () => void;
  readonly onStop: () => void;
}): JSX.Element {
  const t = useTranslations('games.game');
  const sides = useTranslations('games.filters');
  const action = ACTION[status];
  const started = status !== 'idle' && status !== 'unsupported';
  return (
    <div className="flex flex-col gap-2">
      {action !== undefined && (
        <Action label={t(action)} onPress={status === 'running' ? onStop : onStart} />
      )}
      {status === 'idle' && <p className="text-sm text-fg-muted">{t('downloadNote')}</p>}
      {(status === 'running' || status === 'stopped') && (
        <p role="status" className="text-fg-muted">{t('progress', { done, total })}</p>
      )}
      {status === 'failed' && <p>{t('failed')}</p>}
      {status === 'unsupported' && <p>{t('unsupported')}</p>}
      {status === 'done' && summary !== null && (
        <section aria-label={t('summary.title')} className="grid grid-cols-2 gap-4">
          <SideCard name={sides('white')} summary={summary.white} />
          <SideCard name={sides('black')} summary={summary.black} />
        </section>
      )}
      {started && (
        <p className="text-sm text-fg-muted">
          {t.rich('credit', {
            engine: (c) => <NewTabLink href={ENGINE_SOURCE}>{c}</NewTabLink>,
            licence: (c) => <NewTabLink href={ENGINE_LICENCE}>{c}</NewTabLink>,
          })}
        </p>
      )}
    </div>
  );
}
```

In the viewer, `done` is `Math.max(0, state.evaluations.length - 1)` (moves analysed) and `total` is `positions.length - 1` (moves in the game). Check that `SECONDARY_BUTTON` is exported from `apps/web/src/app/buttons.ts` (it is, line 42) and fix the relative import depth if the folder differs.

- [ ] **Step 8: Wire the viewer.** `GameViewer` gets `openEngine?: () => Engine` (default `openStockfish`) and:

```tsx
  const fens = useMemo(() => positions.map((p) => p.fen), [positions]);
  const { state, start, stop } = useGameAnalysis(fens, openEngine);
  const analysis = useMemo(() => analyseGame(fens, state.evaluations), [fens, state.evaluations]);
  const marks = analysis.moves.map((m, i) =>
    i === 0 ? undefined : { evalText: evalText(m.score), label: m.label },
  );
  const next = analysis.moves[ply + 1];
```

- pass `autoShapes: bestArrow(next)` into `boardView` (add a parameter);
- under `<Steps>`: `<AnalysisPanel .../>`, then `{analysis.moves.length > 1 && <EvalGraph scores={analysis.moves.map((m) => m.score)} total={positions.length} ply={ply} onGoto={setPly} />}` and `<BestMoveLine ply={ply} san={positions[ply + 1]?.san ?? null} next={next} />`. On `lg` the graph goes in the second column above the move list: wrap the second column as `<div className="flex flex-col gap-3">` holding the graph (desktop only, `hidden lg:block`) and `GameMoves`; under the board the graph shows below `lg` only (`lg:hidden`). Render it once per breakpoint with those classes rather than measuring the screen.
- `GameMoves` gets `marks={marks}`.

Extend `game-viewer.test.tsx` with a fake engine (`openEngine` prop returning an `Engine` whose `evaluate` resolves scripted scores; pick scores so that 2... e5 drops from +0.2 to +2.5 for Black: a blunder) and assert:
  - before Analyse: no glyphs, the Analyse button;
  - after Analyse resolves: the move list shows `??` beside `e5` and an eval beside each move; the summary shows "1 blunder" for Black; stepping to ply 1 shows the "Best was" line and the board mock receives an arrow (add `data-shapes={view.autoShapes.length}` to the board mock);
  - pressing a graph column moves the current move.

- [ ] **Step 9: Run the web tests**

Run: `cd apps/web && pnpm exec vitest run --config vitest.component.config.ts 'src/app/games/[id]'`
Expected: PASS, every file in the folder.

- [ ] **Step 10: ux-designer sign-off** at 390 px and 1280 px, light and dark, on a seeded game: the Analyse button placement, the graph height, the label colours' contrast, the summary table. Apply its requested changes before committing.

- [ ] **Step 11: Commit** (lead): `node quality/gate.mjs check --static && git add 'apps/web/src/app/games/[id]' apps/web/src/app/tokens.css apps/web/src/i18n/messages/en.json docs/design/README.md && git commit -m "feat(web): Analyse on a game: evaluations, graph, labels, best move, accuracy (#469)" -- 'apps/web/src/app/games/[id]' apps/web/src/app/tokens.css apps/web/src/i18n/messages/en.json docs/design/README.md`

---

### Task 11: The real engine, end to end, and the budget

**Files:**
- Create: `apps/web/e2e/game-analysis.spec.ts`
- Modify: `apps/web/e2e/client-bundle.spec.ts`
- Modify (calibration only): `packages/chess/src/analysis/game-analysis.ts`

- [ ] **Step 1: Write the journey.** In `apps/web/e2e/support/games-fixture.ts` export `pgnOf` (today a private function) and add:

```ts
/** A short game with a clear blunder (3... Nf6?? Qxf7#), for the analysis journey (#469). */
export const SCHOLARS_MATE: FixtureGame = {
  event: 'Kaunas club blitz',
  date: '2026.11.30',
  white: PLAYER,
  black: 'Tomas Engine',
  result: '1-0',
  moves: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0',
};
```

Then `apps/web/e2e/game-analysis.spec.ts`:

```ts
import { expect } from '@playwright/test';
import { PLAYER, SCHOLARS_MATE, pgnOf } from './support/games-fixture';
import { addGames, rowAgainst } from './support/games-page';
import { en, newOnboardedAccount, test } from './support/journey';
import { openTab } from './support/nav';

const t = en.games.game;

test(
  'U1: Rokas analyses a short game and sees the blunder, the better move and the accuracy',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await newOnboardedAccount(page, request, PLAYER);
    await openTab(page, en, 'games');
    await page.getByRole('link', { name: en.games.add, exact: true }).click();
    await addGames(page, { paste: pgnOf(SCHOLARS_MATE) }, 'white');
    await openTab(page, en, 'games');
    await rowAgainst(page, SCHOLARS_MATE.black).click();
    await expect(page.getByText(t.downloadNote, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: t.analyse, exact: true }).click();
    await expect(page.getByRole('button', { name: t.stop, exact: true })).toBeVisible();
    // The real engine: 7 positions, a few seconds each on a CI runner.
    await expect(page.getByText(/Accuracy \d+%/).first()).toBeVisible({ timeout: 150_000 });
    await expect(page.getByRole('list', { name: t.moves })).toContainText('Nf6??');
    await expect(page.getByRole('img', { name: t.graph })).toBeVisible();
  },
);
```

Delete the e2e accounts after a local run (docs/agent-team.md).

- [ ] **Step 2: The bundle check.** In `client-bundle.spec.ts` add:

```ts
test('no client chunk carries the engine', async () => {
  test.skip(test.info().project.name !== 'desktop-chromium');
  const files = await scripts(STATIC);
  const found: string[] = [];
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    if (text.includes('Stockfish') && text.includes('WebAssembly.instantiate'))
      found.push(file);
  }
  expect(found).toEqual([]);
});
```

- [ ] **Step 3: Run E2E locally** against a production build (`pnpm --filter @mychess/web build`, then from `apps/web` `pnpm exec playwright test e2e/game-analysis.spec.ts e2e/client-bundle.spec.ts`).
Expected: PASS on desktop-chromium and the mobile project.

- [ ] **Step 4: Calibrate the budget (R-288).** On the local production build, open a 40-move game (any persona seed game of about 40 moves, or a pasted one) in Chrome on a recent laptop, press Analyse and time it to "Accuracy". Repeat with Chrome DevTools CPU throttling 4x as the mid-range phone stand-in.
  - Target: 30-60 s unthrottled and 60-120 s throttled.
  - Change `ENGINE_NODES_PER_POSITION` in proportion (time scales roughly linearly with nodes) and re-time until both are in range. Round to a multiple of 50,000.
  - Record the final number and both timings in the constant's comment and in the closing comment of the slice issue.

- [ ] **Step 5: Fix the spec's download size.** In `docs/superpowers/specs/2026-12-02-engine-game-analysis-design.md` replace "about 7 MB" with "about 2 MB" (the lite single-threaded build is 1.7 MB) in both places.

- [ ] **Step 6: Full gate, then commit and push** (lead):

```bash
node quality/gate.mjs check && git add apps/web/e2e packages/chess/src/analysis/game-analysis.ts docs/superpowers/specs/2026-12-02-engine-game-analysis-design.md && git commit -m "test(e2e): analyse a game with the real engine; budget calibrated (#469)" -- apps/web/e2e packages/chess/src/analysis/game-analysis.ts docs/superpowers/specs/2026-12-02-engine-game-analysis-design.md && git push
```

Expected: gate PASSED; CI green on every job including both mobile parts; deploy.

---

### After the slice

- `mp-code-review` on the slice's diff; `improve-codebase-architecture` on its files; `retro` (CLAUDE.md).
- security-reviewer: a short look at the worker loading (same origin, versioned path, no new header, no data leaves the browser).
- Close the slice issue with the commit range, the CI run and the calibrated budget; slice 2 (Opponents' games on an in-app board) gets its own plan.
