/**
 * Where a player stands on a repertoire, as their coach sees it: each
 * player move in exactly one state (R-151), counted for the repertoire, each
 * variation and each of its lines (R-152), with Mastered (R-56, R-178) on
 * each and the share learned (R-177).
 * Reviews of moves the graph does not hold (dormant) never count.
 */
import { lineTextsFromTrunk, numbering } from '../repertoire/notation';
import {
  isPlayerMove,
  moveKey,
  playerKeys,
  type Variation,
  type RepertoireGraph,
  type RepertoireMove,
} from '../repertoire/graph';
import { variationWalks, type VariationWalk } from '../repertoire/walk';
import { moveState, type MoveState, type TrackedReview } from './move-state';
import { mastered } from './progress';

export type ProgressCounts = Readonly<Record<MoveState, number>>;

/** A set of moves' counts and whether it is mastered. */
export interface Standing {
  readonly counts: ProgressCounts;
  readonly mastered: boolean;
}

/**
 * One line of a variation, written from where it leaves the variation's trunk
 * and numbered from the variation root, with its signs (R-268):
 * "… 5. a4! Bf5".
 */
export interface LineProgress extends Standing {
  readonly text: string;
}

export interface VariationProgress extends Standing {
  readonly variation: Variation;
  readonly lines: readonly LineProgress[];
}

export interface RepertoireProgress extends Standing {
  readonly variations: readonly VariationProgress[];
}

/** How many player moves the counts cover, in every state. */
export function totalMoves(counts: ProgressCounts): number {
  return counts.notStarted + counts.skipped + counts.due + counts.learned;
}

/**
 * Whether nothing is started: there are moves and every one is still to
 * learn (a move skipped by "I know this" before R-274 is started, R-151).
 */
export function isUnstarted(counts: ProgressCounts): boolean {
  return counts.notStarted > 0 && counts.notStarted === totalMoves(counts);
}

/**
 * R-177: learned moves (not due, skipped or not started) as a whole
 * percentage of all player moves, matching the learned count; null with no
 * player moves.
 */
export function percentLearned(counts: ProgressCounts): number | null {
  const total = totalMoves(counts);
  return total === 0 ? null : Math.round((counts.learned / total) * 100);
}

/** What every standing is read from. */
interface Reading {
  readonly reviews: ReadonlyMap<string, TrackedReview>;
  readonly now: Date;
}

/**
 * A progress (the repertoire's, a variation's or a line's) as its bare
 * standing: the counts and Mastered alone, for a caller that keeps them
 * apart from the drill-down.
 */
export function standingOf(progress: Standing): Standing {
  return { counts: progress.counts, mastered: progress.mastered };
}

function keysStanding(keys: readonly string[], reading: Reading): Standing {
  const counts: Record<MoveState, number> = {
    notStarted: 0,
    skipped: 0,
    due: 0,
    learned: 0,
  };
  for (const key of keys) {
    counts[moveState(reading.reviews.get(key), reading.now)] += 1;
  }
  return {
    counts,
    mastered: mastered({ kind: 'moves', keys }, reading.reviews, reading.now),
  };
}

/** The player-move keys of `moves`, each once, in order. */
const playerKeysOf = (
  graph: RepertoireGraph,
  moves: readonly RepertoireMove[],
): string[] => [
  ...new Set(
    moves
      .filter((m) => isPlayerMove(graph, m))
      .map((m) => moveKey(m.from, m.san)),
  ),
];

/** The repertoire's player-move keys, each once. */
const allPlayerKeys = (graph: RepertoireGraph): string[] => [
  ...new Set(playerKeys(graph)),
];

/** The whole repertoire's standing: what the player page and grid show. */
export function repertoireStanding(
  graph: RepertoireGraph,
  reviews: ReadonlyMap<string, TrackedReview>,
  now: Date,
): Standing {
  return keysStanding(allPlayerKeys(graph), { reviews, now });
}

function variationProgress(
  graph: RepertoireGraph,
  variation: Variation,
  walk: VariationWalk,
  reading: Reading,
): VariationProgress {
  const paths = walk
    .paths()
    .filter((path) => playerKeysOf(graph, path).length > 0);
  const texts = lineTextsFromTrunk(paths, numbering(variation.rootKey));
  const lines = paths.map((path, index): LineProgress => ({
    text: texts[index] ?? '',
    ...keysStanding(playerKeysOf(graph, path), reading),
  }));
  return {
    variation,
    ...keysStanding(playerKeysOf(graph, walk.moves()), reading),
    lines,
  };
}

/**
 * The drill-down of R-152: the repertoire, each variation in order, and each
 * line of the variation's tree (`paths`, linear in the variation's size) that
 * holds a player move.
 */
export function progressOf(
  graph: RepertoireGraph,
  reviews: ReadonlyMap<string, TrackedReview>,
  now: Date,
): RepertoireProgress {
  const reading = { reviews, now };
  const walks = variationWalks(graph);
  return {
    ...keysStanding(allPlayerKeys(graph), reading),
    variations: graph.variations.map((c) =>
      variationProgress(graph, c, walks(c.id), reading),
    ),
  };
}
