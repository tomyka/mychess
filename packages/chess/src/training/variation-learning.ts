/**
 * Variation learning (R-269, R-270, R-271): a player learns one variation of a
 * repertoire at a time. A variation is in progress from its first move a
 * learn pass taught (the open variation the training day holds) until it has
 * no untracked own-side moves; while it is, no other variation of that
 * repertoire may start, and starting one uses a variation of the day's
 * Allowance. The one place these rules live: `variationStates` answers a
 * training day, `variationOpenedBy` and `completedOpenVariations` what a learned
 * move or an edit does to the stored open variation.
 */
import type { RepertoireGraph } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import { ok, refuse, type Result } from '../result';
import { movesWeight, NO_PRIORITY, type ReviewPriority } from './game-priority';
import { variationKeysOf, scopeKeys } from './scope';

/** Why a variation cannot be learned now: message-catalogue keys. */
export const VARIATION_REFUSALS = {
  /** Another variation of the repertoire is in progress (R-270). */
  inProgress: 'training.variation.inProgress',
  /** The day's variations are used (R-269). */
  noneLeftToday: 'training.variation.noneLeftToday',
  /** Every own move of the variation is tracked. */
  nothingNew: 'training.variation.nothingNew',
} as const;

export type VariationRefusal =
  | {
      readonly reason: typeof VARIATION_REFUSALS.inProgress;
      /** The variation to finish first. */
      readonly variationId: string;
    }
  | {
      readonly reason:
        | typeof VARIATION_REFUSALS.noneLeftToday
        | typeof VARIATION_REFUSALS.nothingNew;
    };

/** The refusal that names the variation in progress to finish first (R-270). */
export type InProgressRefusal = Extract<
  VariationRefusal,
  { readonly reason: typeof VARIATION_REFUSALS.inProgress }
>;

/** Learning a variation now: starting it or continuing it, and its new moves. */
interface VariationLearn {
  readonly kind: 'start' | 'continue';
  /** The variation's untracked own moves: what a session of it teaches. */
  readonly count: number;
}

export type VariationLearnState = Result<VariationLearn, VariationRefusal>;

/**
 * The variation's own moves, each once, in line order: what learning it
 * covers; none for a variation the graph does not hold.
 */
export const variationOwnKeys = (
  graph: RepertoireGraph,
  variationId: string,
): string[] => scopeKeys({ kind: 'variation', graph, variationId });

/**
 * Whether the variation has no untracked own move: its learning is complete
 * (R-270), whether its last move was learned or an edit removed it
 * (R-271). A variation the graph does not hold is complete.
 */
export const isVariationComplete = (
  graph: RepertoireGraph,
  variationId: string,
  tracked: ReadonlySet<string>,
): boolean =>
  variationOwnKeys(graph, variationId).every((key) => tracked.has(key));

/** A variation's untracked own moves by id; 0 for one the graph does not hold. */
type UntrackedCount = (variationId: string) => number;

/** Each variation's own moves, by id, from one walk of each. */
function ownKeysAll(graph: RepertoireGraph): Map<string, string[]> {
  const walks = variationWalks(graph);
  return new Map(
    graph.variations.map((c) => [c.id, variationKeysOf(graph, walks(c.id))]),
  );
}

/**
 * Every variation's untracked own moves counted at once: the position index
 * is built once for the graph, so the whole repertoire costs one walk of
 * each variation, not one per question asked of it.
 */
function countAll(
  own: ReadonlyMap<string, readonly string[]>,
  tracked: ReadonlySet<string>,
): UntrackedCount {
  const counts = new Map(
    [...own].map(([id, keys]) => [
      id,
      keys.filter((key) => !tracked.has(key)).length,
    ]),
  );
  return (variationId) => counts.get(variationId) ?? 0;
}

/**
 * The variation with untracked moves whose positions come up most in the
 * player's games (R-315), the first in variation order among equals (and
 * so without games, R-273); null when every variation is tracked.
 */
function heaviest(
  graph: RepertoireGraph,
  count: UntrackedCount,
  weight: (variationId: string) => number,
): string | null {
  let best: { id: string; weight: number } | null = null;
  for (const { id } of graph.variations) {
    if (count(id) === 0) continue;
    const w = weight(id);
    if (best === null || w > best.weight) best = { id, weight: w };
  }
  return best?.id ?? null;
}

/**
 * The repertoire's variation in progress: its open variation while that is not
 * complete (R-270, R-271); else null. A variation the graph no longer holds
 * is complete, so it is not in progress.
 */
function inProgress(
  isComplete: (variationId: string) => boolean,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
): string | null {
  const variationId = open.get(repertoireId);
  if (variationId === undefined) return null;
  return isComplete(variationId) ? null : variationId;
}

/** What `variationOpenedBy` decides from: one learned move (R-270). */
export interface VariationOpeningFacts {
  /** The graph of the repertoire whose learn pass taught the move. */
  readonly graph: RepertoireGraph;
  readonly repertoireId: string;
  /** The open variation by repertoire id. */
  readonly open: ReadonlyMap<string, string>;
  /**
   * The player's tracked keys, the move among them; only those of
   * `variationOpeningKeys` are read, so a caller may pass just the tracked
   * ones among them.
   */
  readonly tracked: ReadonlySet<string>;
  /** The variation the move's learn pass named. */
  readonly variationId: string;
  readonly moveKey: string;
}

/** What a learned move does to its repertoire's open variation. */
export interface VariationOpening {
  /** The variation that becomes open (a row starts); null when none does. */
  readonly start: string | null;
  /** The open variation, already complete, that closes first; null when none. */
  readonly close: string | null;
}

const NOTHING: VariationOpening = { start: null, close: null };

/**
 * The keys whose tracking `variationOpenedBy` reads for a move `variationId`
 * taught in `repertoireId`: the open variation's own keys when another
 * variation of the repertoire is open (is it still in progress?); none when
 * nothing is open or the move's own variation is. What a caller looks up.
 */
export function variationOpeningKeys(
  graph: RepertoireGraph,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
  variationId: string,
): string[] {
  const openId = open.get(repertoireId);
  return openId === undefined || openId === variationId
    ? []
    : variationOwnKeys(graph, openId);
}

/**
 * The variation a learned move opens (R-270): the variation its learn pass
 * named, when that variation holds the move as its own, is not already open,
 * and no other variation of the repertoire is in progress. An open variation
 * that reads complete (its last moves were tracked elsewhere) closes first.
 * A variation that does not hold the move (a stale tab, a forged result)
 * opens nothing. Recording a result (the server) and catching a training
 * day up with moves learned since its snapshot (the browser) both ask this.
 */
export function variationOpenedBy(
  learned: VariationOpeningFacts,
): VariationOpening {
  const { graph, repertoireId, open, tracked, variationId, moveKey } = learned;
  const openId = open.get(repertoireId);
  if (openId === variationId) return NOTHING;
  if (!variationOwnKeys(graph, variationId).includes(moveKey)) return NOTHING;
  if (openId === undefined) return { start: variationId, close: null };
  const isComplete = (id: string) => isVariationComplete(graph, id, tracked);
  return inProgress(isComplete, repertoireId, open) === null
    ? { start: variationId, close: openId }
    : NOTHING;
}

/**
 * The repertoires whose open variation reads complete (R-270, R-271): their
 * open rows close, so a later edit adding moves does not reopen them.
 * Tracking is the player's, whichever repertoire taught a move, so any
 * learn pass can complete any repertoire's open variation. A repertoire
 * `graphOf` does not know is left open.
 */
export function completedOpenVariations(
  open: ReadonlyMap<string, string>,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
  tracked: ReadonlySet<string>,
): string[] {
  return [...open].flatMap(([repertoireId, variationId]) => {
    const graph = graphOf(repertoireId);
    return graph !== undefined &&
      isVariationComplete(graph, variationId, tracked)
      ? [repertoireId]
      : [];
  });
}

/** What `variationStates` decides from: one repertoire on a training day. */
export interface VariationFacts {
  readonly graph: RepertoireGraph;
  readonly repertoireId: string;
  readonly tracked: ReadonlySet<string>;
  /** The open variation by repertoire id (the stored, uncompleted row). */
  readonly open: ReadonlyMap<string, string>;
  /** Variations the repertoire may still start today (`allowanceLeft`). */
  readonly startsLeft: number;
  /** What the player's real games say (R-315); absent, variation order. */
  readonly priority?: ReviewPriority;
}

/**
 * May the player learn `variationId` now (R-269, R-270)? Nothing new
 * refuses first; the variation in progress continues whatever the day's
 * limit; another variation in progress refuses; a start needs a variation
 * left today.
 */
function decide(
  count: UntrackedCount,
  current: string | null,
  variationId: string,
  startsLeft: number,
): VariationLearnState {
  const untracked = count(variationId);
  if (untracked === 0) return refuse(VARIATION_REFUSALS.nothingNew);
  if (current === variationId)
    return ok({ kind: 'continue', count: untracked });
  if (current !== null)
    return refuse(VARIATION_REFUSALS.inProgress, { variationId: current });
  if (startsLeft <= 0) return refuse(VARIATION_REFUSALS.noneLeftToday);
  return ok({ kind: 'start', count: untracked });
}

/** Every variation of one repertoire, as variation learning answers it today. */
export interface RepertoireVariations {
  /** Whether each variation may be learned now, by id in variation order. */
  readonly states: ReadonlyMap<string, VariationLearnState>;
  /**
   * The variation a learn session of it teaches: the one in progress, else
   * the one with untracked moves that comes up most in the player's games,
   * the first in variation order among equals (R-315, R-273); null when
   * every variation is tracked.
   */
  readonly toLearn: string | null;
  /** How much each variation comes up in the player's games (`movesWeight`). */
  readonly weight: (variationId: string) => number;
}

/**
 * Variation learning's answer for every variation of one repertoire, and the
 * variation it learns next, from one walk of the graph. What a training day
 * reads for each repertoire it holds (`learnOutlook`), so the answers agree
 * and the day's variation allowance is enforced in one place. A variation the
 * graph does not hold has no state.
 */
export function variationStates(facts: VariationFacts): RepertoireVariations {
  const { graph, repertoireId, tracked, open, startsLeft } = facts;
  const own = ownKeysAll(graph);
  const count = countAll(own, tracked);
  const priority = facts.priority ?? NO_PRIORITY;
  const weight = (id: string): number =>
    movesWeight(priority, own.get(id) ?? []);
  const current = inProgress((id) => count(id) === 0, repertoireId, open);
  return {
    states: new Map(
      graph.variations.map((c) => [
        c.id,
        decide(count, current, c.id, startsLeft),
      ]),
    ),
    toLearn: current ?? heaviest(graph, count, weight),
    weight,
  };
}
