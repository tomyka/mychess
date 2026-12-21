/**
 * Practice (R-320, #504): a session over a repertoire, or one variation of
 * it, at any time, even with nothing due or the day's budget used. It asks
 * the tracked moves (learned or skipped) in line order, every one of them;
 * untracked moves are left to learning. The review session asks them in
 * its practice mode: answers are checked, shown and repeated as in a
 * review, a right one is not graded and a miss is a Lapse due now.
 */
import { isPlayerMove, moveKey } from '../repertoire/graph';
import { variationWalks } from '../repertoire/walk';
import type { ProgressCounts } from './coach-progress';
import type { LearnFocus } from './learn-plan';
import type { QueueItem } from './queue';
import type { ReviewState } from './schedule';
import type { TrainingRepertoire } from './scope';

/** What practice reads of a training day. */
export interface PracticeDay {
  readonly repertoires: readonly TrainingRepertoire[];
  readonly reviews: ReadonlyMap<string, ReviewState>;
  /** The variation practised, in its repertoire; absent for every variation. */
  readonly focus?: LearnFocus | undefined;
}

/** The variations of `repertoire` practice covers: the focused one, or all. */
const variationsOf = (
  repertoire: TrainingRepertoire,
  focus: LearnFocus | undefined,
): readonly string[] =>
  focus?.repertoireId === repertoire.id
    ? [focus.variationId]
    : repertoire.graph.variations.map((v) => v.id);

/** The player moves of `repertoire`'s practised variations, in line order. */
function playerMoves(
  repertoire: TrainingRepertoire,
  focus: LearnFocus | undefined,
): QueueItem[] {
  const { graph, id } = repertoire;
  const walks = variationWalks(graph);
  return variationsOf(repertoire, focus)
    .flatMap((variationId) => walks(variationId).moves())
    .filter((m) => isPlayerMove(graph, m))
    .map((m) => ({
      key: moveKey(m.from, m.san),
      repertoireId: id,
      fromKey: m.from,
      san: m.san,
    }));
}

/**
 * The player moves of a scope's active repertoires, or of its focused
 * variation, that `asked` keeps, each key once, in line order. A paused
 * assignment trains nothing (R-46). Practice keeps the tracked moves; a
 * self-test (R-321) keeps them all.
 */
export function scopeItems(
  day: Omit<PracticeDay, 'reviews'>,
  asked: (key: string) => boolean,
): QueueItem[] {
  const seen = new Set<string>();
  return day.repertoires
    .filter((r) => !r.paused)
    .flatMap((r) => playerMoves(r, day.focus))
    .filter((item) => {
      if (seen.has(item.key) || !asked(item.key)) return false;
      seen.add(item.key);
      return true;
    });
}

/**
 * The moves a practice session asks, each key once, in line order: the
 * tracked moves of the active repertoires, or of the focused variation. A
 * paused assignment trains nothing (R-46), practice included.
 */
export const practiceItems = (day: PracticeDay): QueueItem[] =>
  scopeItems(day, (key) => day.reviews.has(key));

/** Whether a scope with these counts has a tracked move to practise (R-320). */
export const canPractise = (counts: ProgressCounts): boolean =>
  counts.learned + counts.due + counts.skipped > 0;
