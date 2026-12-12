/**
 * The lines to learn (R-144, R-269): every untracked new move of one
 * variation, as whole lines from the variation's root, so each new move is
 * learned in context. Which variation, and whether it may be learned now, is
 * variation learning's (`variation-learning.ts`); the plan has no daily cut.
 *
 * Each path of the variation's walk tree (`VariationWalk.paths`) is a
 * candidate line, so each move is learned on the path the walk takes to
 * it. A path through a transposition ends there; the moves after it are
 * on the path the walk took first.
 */
import {
  isPlayerMove,
  moveKey,
  type RepertoireMove,
} from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import type { TrainingRepertoire } from './scope';

/** `covered`: a player move tracked before, or planned earlier in this plan. */
type LearnStepKind = 'opponent' | 'covered' | 'new';

export interface LearnPlanStep {
  readonly kind: LearnStepKind;
  readonly move: RepertoireMove;
  readonly key: string;
  /**
   * The variation holds more than one move from this move's position: the
   * line branches here (R-282, which keeps the lead-in short of a branch).
   */
  readonly branches: boolean;
}

export interface LearnLine {
  readonly repertoireId: string;
  readonly variationId: string;
  readonly rootKey: string;
  /** From the variation's root; the last step is `new`. */
  readonly steps: readonly LearnPlanStep[];
}

/** One variation to learn instead of the next one in order (R-272). */
export interface LearnFocus {
  readonly repertoireId: string;
  readonly variationId: string;
}

/** A step of `move`; `planned` holds the keys tracked or planned so far, and gains a new one. */
function stepOf(
  repertoire: TrainingRepertoire,
  move: RepertoireMove,
  planned: Set<string>,
  branchPoints: ReadonlySet<string>,
): LearnPlanStep {
  const key = moveKey(move.from, move.san);
  const branches = branchPoints.has(move.from);
  if (!isPlayerMove(repertoire.graph, move))
    return { kind: 'opponent', move, key, branches };
  if (planned.has(key)) return { kind: 'covered', move, key, branches };
  planned.add(key);
  return { kind: 'new', move, key, branches };
}

/** The positions where `variationId` holds more than one move: its branch points. */
function branchPointsOf(
  repertoire: TrainingRepertoire,
  variationId: string,
): ReadonlySet<string> {
  const seen = new Set<string>();
  const branchPoints = new Set<string>();
  for (const move of repertoire.graph.moves) {
    if (!move.variations.includes(variationId)) continue;
    if (seen.has(move.from)) branchPoints.add(move.from);
    seen.add(move.from);
  }
  return branchPoints;
}

/** The path's steps up to its last new move; none when it has nothing new. */
function planPath(
  repertoire: TrainingRepertoire,
  path: readonly RepertoireMove[],
  planned: Set<string>,
  branchPoints: ReadonlySet<string>,
): LearnPlanStep[] {
  const steps = path.map((move) =>
    stepOf(repertoire, move, planned, branchPoints),
  );
  const last = steps.findLastIndex((s) => s.kind === 'new');
  return steps.slice(0, last + 1);
}

/**
 * The lines that teach every untracked new move of `variationId` (R-269: no
 * daily cut), as paths of its walk tree from the variation root. Keys in
 * `tracked` are never planned; a key two paths hold is planned once, on
 * the first. A paused repertoire (R-46), or a variation it does not hold,
 * plans nothing.
 */
export function learnPlan(
  repertoire: TrainingRepertoire,
  tracked: ReadonlySet<string>,
  variationId: string,
): LearnLine[] {
  const variation = repertoire.graph.variations.find(
    (c) => c.id === variationId,
  );
  if (repertoire.paused || variation === undefined) return [];
  const planned = new Set(tracked);
  const branchPoints = branchPointsOf(repertoire, variationId);
  const plan: LearnLine[] = [];
  for (const path of variationWalks(repertoire.graph)(variationId).paths()) {
    const steps = planPath(repertoire, path, planned, branchPoints);
    if (steps.length > 0)
      plan.push({
        repertoireId: repertoire.id,
        variationId,
        rootKey: variation.rootKey,
        steps,
      });
  }
  return plan;
}
