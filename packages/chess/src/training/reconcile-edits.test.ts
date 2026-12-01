/**
 * Reconciliation under arbitrary coach edits (R-23, R-53, R-121, ruling
 * Q30): for any sequence of builder edits, the keys a player held before and
 * holds after split into kept, to learn and dormant, and the edit's player
 * move changes name the same keys.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { legalMoves, type BoardMove } from '../legal-moves';
import { importPgn } from '../pgn/import-pgn';
import { netMoveChanges, playerMoveChanges } from '../repertoire/changes';
import { addMove, removeMove } from '../repertoire/edit';
import type { Variation, RepertoireGraph, Side } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import { reconcile } from './progress';
import { repertoireKeys, scopeKeys, type TrainingRepertoire } from './scope';

function graphOf(pgn: string, side: Side): RepertoireGraph {
  const r = importPgn(pgn, side);
  if (!r.ok) throw new Error(r.refusal.reason);
  return r.value.graph;
}

/**
 * Two variations per side, with sidelines; the white Italian variation holds a
 * transposition (1... e5 2. Nf3 Nc6 and 1... Nc6 2. Nf3 e5 meet), and the
 * Scotch shares its first moves with the Italian.
 */
const WHITE = `[Event "Italian"]

1. e4 e5 (1... Nc6 2. Nf3 e5) 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 Bc5 (3... Nf6 4. Ng5) 4. c3 *

[Event "Scotch"]

1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 *`;

const BLACK = `[Event "Sicilian"]

1. e4 c5 2. Nf3 (2. Nc3 Nc6) d6 3. d4 cxd4 4. Nxd4 Nf6 *

[Event "Indian"]

1. d4 Nf6 2. c4 (2. Nf3 g6) e6 *`;

const BASES = [graphOf(WHITE, 'white'), graphOf(BLACK, 'black')] as const;

/** One builder edit: add or remove, in a variation, at a position, which move. */
type Step = readonly [
  add: boolean,
  variation: number,
  at: number,
  pick: number,
];

const pickFrom = <T>(items: readonly T[], n: number): T | undefined =>
  items[n % Math.max(items.length, 1)];

/**
 * `legalMoves`, once per position. The edits keep revisiting the few
 * positions of the base repertoires, and chess.js builds two FENs for every
 * legal move, so generating them again is the bulk of the edits' cost (#287).
 */
const movesAt = new Map<string, readonly BoardMove[]>();
function legalMovesAt(key: string): readonly BoardMove[] {
  const known = movesAt.get(key);
  if (known !== undefined) return known;
  const moves = legalMoves(key);
  movesAt.set(key, moves);
  return moves;
}

/** Adds a legal move from a position the variation reaches; a refusal is no edit. */
function addStep(
  graph: RepertoireGraph,
  variation: Variation,
  [, , at, pick]: Step,
): RepertoireGraph {
  const reached = [
    variation.rootKey,
    ...variationWalks(graph)(variation.id)
      .moves()
      .map((m) => m.to),
  ];
  const from = pickFrom(reached, at) ?? variation.rootKey;
  const move = pickFrom(legalMovesAt(from), pick);
  if (move === undefined) return graph;
  const r = addMove(graph, variation.id, from, move.san);
  return r.ok ? r.value : graph;
}

/** Removes one of the variation's moves, with what only it reached. */
function removeStep(
  graph: RepertoireGraph,
  variation: Variation,
  [, , at]: Step,
): RepertoireGraph {
  const move = pickFrom(variationWalks(graph)(variation.id).moves(), at);
  if (move === undefined) return graph;
  const r = removeMove(graph, variation.id, move.from, move.san);
  return r.ok ? r.value : graph;
}

function applyStep(graph: RepertoireGraph, step: Step): RepertoireGraph {
  const variation = pickFrom(graph.variations, step[1]);
  if (variation === undefined) return graph;
  return step[0]
    ? addStep(graph, variation, step)
    : removeStep(graph, variation, step);
}

/** Every graph along the edits, the base first. */
const versions = (base: RepertoireGraph, steps: readonly Step[]) =>
  steps.reduce<RepertoireGraph[]>(
    (acc, step) => [...acc, applyStep(acc[acc.length - 1] ?? base, step)],
    [base],
  );

const heldBy = (graph: RepertoireGraph): ReadonlySet<string> =>
  repertoireKeys([
    { id: 'r', graph, active: true } satisfies TrainingRepertoire,
  ]);

const minus = (a: ReadonlySet<string>, b: ReadonlySet<string>): string[] =>
  [...a].filter((k) => !b.has(k)).sort();

const sortedKeys = (links: readonly { moveKey: string }[]): string[] =>
  [...new Set(links.map((l) => l.moveKey))].sort();

const step: fc.Arbitrary<Step> = fc.tuple(
  fc.boolean(),
  fc.nat(3),
  fc.nat(40),
  fc.nat(40),
);
const edits = fc.tuple(
  fc.constantFrom(...BASES),
  fc.array(step, { minLength: 1, maxLength: 8 }),
);

interface Edited {
  readonly before: RepertoireGraph;
  readonly after: RepertoireGraph;
  readonly path: readonly RepertoireGraph[];
}

const edited = (base: RepertoireGraph, steps: readonly Step[]): Edited => {
  const path = versions(base, steps);
  return { before: base, after: path[path.length - 1] ?? base, path };
};

// Each property makes 100 edit sequences of up to 8 builder edits, and every
// edit plays its move and classifies the variation's main line through chess.js.
// With `legalMovesAt` that is about 0.4 s per test under coverage on an idle
// machine (1.5 s without it). A gate run with coverage and other work on the
// machine still passed vitest's 5 s default (#287), so each test gets a
// budget that survives a starved machine.
const EDITING_A_HUNDRED_TIMES = 30_000;

/** Runs a property over arbitrary edits of each base repertoire. */
function forAnyEdit(check: (e: Edited) => void): void {
  fc.assert(
    fc.property(edits, ([base, steps]) => {
      check(edited(base, steps));
    }),
    { numRuns: 100 },
  );
}

describe('reconcile across arbitrary coach edits (R-23, R-53, R-121)', () => {
  it(
    'keeps the keys held before and after, queues the new ones and parks the removed ones',
    () => {
      forAnyEdit(({ before, after }) => {
        const was = heldBy(before);
        const now = heldBy(after);
        const reviews = new Map([...was].map((k) => [k, k]));
        expect(
          reconcile([{ id: 'r', graph: after, active: true }], reviews),
        ).toEqual({
          kept: [...now].filter((k) => was.has(k)).sort(),
          toLearn: minus(now, was),
          dormant: minus(was, now),
        });
      });
    },
    EDITING_A_HUNDRED_TIMES,
  );

  it(
    'names the same added and removed keys in the edit as reconcile does',
    () => {
      forAnyEdit(({ before, after }) => {
        const r = reconcile(
          [{ id: 'r', graph: after, active: true }],
          new Map([...heldBy(before)].map((k) => [k, k])),
        );
        const changes = playerMoveChanges(before, after);
        expect(sortedKeys(changes.added)).toEqual(r.toLearn);
        expect(sortedKeys(changes.removed)).toEqual(r.dormant);
      });
    },
    EDITING_A_HUNDRED_TIMES,
  );

  it(
    'nets the step-by-step changes to the same keys, a key removed and re-added included',
    () => {
      forAnyEdit(({ before, after, path }) => {
        const steps = path
          .slice(1)
          .map((graph, i) => playerMoveChanges(path[i] ?? before, graph));
        const net = netMoveChanges(steps);
        expect(sortedKeys(net.added)).toEqual(
          minus(heldBy(after), heldBy(before)),
        );
        expect(sortedKeys(net.removed)).toEqual(
          minus(heldBy(before), heldBy(after)),
        );
      });
    },
    EDITING_A_HUNDRED_TIMES,
  );

  it(
    'holds exactly the keys its variations cover',
    () => {
      forAnyEdit(({ after }) => {
        const covered = after.variations.flatMap((c) =>
          scopeKeys({ kind: 'variation', graph: after, variationId: c.id }),
        );
        expect(new Set(covered)).toEqual(heldBy(after));
      });
    },
    EDITING_A_HUNDRED_TIMES,
  );
});
