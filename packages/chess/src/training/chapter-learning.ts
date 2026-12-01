/**
 * Chapter learning (R-269, R-270, R-271): a player learns one chapter of a
 * repertoire at a time. A chapter is in progress from its first move a
 * learn pass taught (the open chapter the training day holds) until it has
 * no untracked own-side moves; while it is, no other chapter of that
 * repertoire may start, and starting one uses a chapter of the day's
 * Allowance. The one place these rules live: `chapterStates` answers a
 * training day, `chapterOpenedBy` and `completedOpenChapters` what a learned
 * move or an edit does to the stored open chapter.
 */
import type { RepertoireGraph } from '../repertoire/graph';
import { chapterWalks } from '../repertoire/walk';
import { ok, refuse, type Result } from '../result';
import { chapterKeysOf, scopeKeys } from './scope';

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

/** The refusal that names the chapter in progress to finish first (R-270). */
export type InProgressRefusal = Extract<
  ChapterRefusal,
  { readonly reason: typeof CHAPTER_REFUSALS.inProgress }
>;

/** Learning a chapter now: starting it or continuing it, and its new moves. */
export interface ChapterLearn {
  readonly kind: 'start' | 'continue';
  /** The chapter's untracked own moves: what a session of it teaches. */
  readonly count: number;
}

export type ChapterLearnState = Result<ChapterLearn, ChapterRefusal>;

/**
 * The chapter's own moves, each once, in line order: what learning it
 * covers; none for a chapter the graph does not hold.
 */
export const chapterOwnKeys = (
  graph: RepertoireGraph,
  chapterId: string,
): string[] => scopeKeys({ kind: 'chapter', graph, chapterId });

/**
 * Whether the chapter has no untracked own move: its learning is complete
 * (R-270), whether its last move was learned or an edit removed it
 * (R-271). A chapter the graph does not hold is complete.
 */
export const isChapterComplete = (
  graph: RepertoireGraph,
  chapterId: string,
  tracked: ReadonlySet<string>,
): boolean => chapterOwnKeys(graph, chapterId).every((key) => tracked.has(key));

/** A chapter's untracked own moves by id; 0 for one the graph does not hold. */
type UntrackedCount = (chapterId: string) => number;

/**
 * Every chapter's untracked own moves counted at once: the position index
 * is built once for the graph, so the whole repertoire costs one walk of
 * each chapter, not one per question asked of it.
 */
function countAll(
  graph: RepertoireGraph,
  tracked: ReadonlySet<string>,
): UntrackedCount {
  const walks = chapterWalks(graph);
  const counts = new Map(
    graph.chapters.map((c) => {
      const own = chapterKeysOf(graph, walks(c.id));
      return [c.id, own.filter((key) => !tracked.has(key)).length];
    }),
  );
  return (chapterId) => counts.get(chapterId) ?? 0;
}

/**
 * The repertoire's chapter in progress: its open chapter while that is not
 * complete (R-270, R-271); else null. A chapter the graph no longer holds
 * is complete, so it is not in progress.
 */
function inProgress(
  isComplete: (chapterId: string) => boolean,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
): string | null {
  const chapterId = open.get(repertoireId);
  if (chapterId === undefined) return null;
  return isComplete(chapterId) ? null : chapterId;
}

/** What `chapterOpenedBy` decides from: one learned move (R-270). */
export interface ChapterOpeningFacts {
  /** The graph of the repertoire whose learn pass taught the move. */
  readonly graph: RepertoireGraph;
  readonly repertoireId: string;
  /** The open chapter by repertoire id. */
  readonly open: ReadonlyMap<string, string>;
  /**
   * The player's tracked keys, the move among them; only those of
   * `chapterOpeningKeys` are read, so a caller may pass just the tracked
   * ones among them.
   */
  readonly tracked: ReadonlySet<string>;
  /** The chapter the move's learn pass named. */
  readonly chapterId: string;
  readonly moveKey: string;
}

/** What a learned move does to its repertoire's open chapter. */
export interface ChapterOpening {
  /** The chapter that becomes open (a row starts); null when none does. */
  readonly start: string | null;
  /** The open chapter, already complete, that closes first; null when none. */
  readonly close: string | null;
}

const NOTHING: ChapterOpening = { start: null, close: null };

/**
 * The keys whose tracking `chapterOpenedBy` reads for a move `chapterId`
 * taught in `repertoireId`: the open chapter's own keys when another
 * chapter of the repertoire is open (is it still in progress?); none when
 * nothing is open or the move's own chapter is. What a caller looks up.
 */
export function chapterOpeningKeys(
  graph: RepertoireGraph,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
  chapterId: string,
): string[] {
  const openId = open.get(repertoireId);
  return openId === undefined || openId === chapterId
    ? []
    : chapterOwnKeys(graph, openId);
}

/**
 * The chapter a learned move opens (R-270): the chapter its learn pass
 * named, when that chapter holds the move as its own, is not already open,
 * and no other chapter of the repertoire is in progress. An open chapter
 * that reads complete (its last moves were tracked elsewhere) closes first.
 * A chapter that does not hold the move (a stale tab, a forged result)
 * opens nothing. Recording a result (the server) and catching a training
 * day up with moves learned since its snapshot (the browser) both ask this.
 */
export function chapterOpenedBy(learned: ChapterOpeningFacts): ChapterOpening {
  const { graph, repertoireId, open, tracked, chapterId, moveKey } = learned;
  const openId = open.get(repertoireId);
  if (openId === chapterId) return NOTHING;
  if (!chapterOwnKeys(graph, chapterId).includes(moveKey)) return NOTHING;
  if (openId === undefined) return { start: chapterId, close: null };
  const isComplete = (id: string) => isChapterComplete(graph, id, tracked);
  return inProgress(isComplete, repertoireId, open) === null
    ? { start: chapterId, close: openId }
    : NOTHING;
}

/**
 * The repertoires whose open chapter reads complete (R-270, R-271): their
 * open rows close, so a later edit adding moves does not reopen them.
 * Tracking is the player's, whichever repertoire taught a move, so any
 * learn pass can complete any repertoire's open chapter. A repertoire
 * `graphOf` does not know is left open.
 */
export function completedOpenChapters(
  open: ReadonlyMap<string, string>,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
  tracked: ReadonlySet<string>,
): string[] {
  return [...open].flatMap(([repertoireId, chapterId]) => {
    const graph = graphOf(repertoireId);
    return graph !== undefined && isChapterComplete(graph, chapterId, tracked)
      ? [repertoireId]
      : [];
  });
}

/** What `chapterStates` decides from: one repertoire on a training day. */
export interface ChapterFacts {
  readonly graph: RepertoireGraph;
  readonly repertoireId: string;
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
function decide(
  count: UntrackedCount,
  current: string | null,
  chapterId: string,
  startsLeft: number,
): ChapterLearnState {
  const untracked = count(chapterId);
  if (untracked === 0) return refuse(CHAPTER_REFUSALS.nothingNew);
  if (current === chapterId) return ok({ kind: 'continue', count: untracked });
  if (current !== null)
    return refuse(CHAPTER_REFUSALS.inProgress, { chapterId: current });
  if (startsLeft <= 0) return refuse(CHAPTER_REFUSALS.noneLeftToday);
  return ok({ kind: 'start', count: untracked });
}

/** Every chapter of one repertoire, as chapter learning answers it today. */
export interface RepertoireChapters {
  /** Whether each chapter may be learned now, by id in chapter order. */
  readonly states: ReadonlyMap<string, ChapterLearnState>;
  /**
   * The chapter a learn session of it teaches: the one in progress, else
   * the first in chapter order with untracked moves (R-273); null when
   * every chapter is tracked.
   */
  readonly toLearn: string | null;
}

/**
 * Chapter learning's answer for every chapter of one repertoire, and the
 * chapter it learns next, from one walk of the graph. What a training day
 * reads for each repertoire it holds (`learnOutlook`), so the answers agree
 * and the day's chapter allowance is enforced in one place. A chapter the
 * graph does not hold has no state.
 */
export function chapterStates(facts: ChapterFacts): RepertoireChapters {
  const { graph, repertoireId, tracked, open, startsLeft } = facts;
  const count = countAll(graph, tracked);
  const current = inProgress((id) => count(id) === 0, repertoireId, open);
  return {
    states: new Map(
      graph.chapters.map((c) => [
        c.id,
        decide(count, current, c.id, startsLeft),
      ]),
    ),
    toLearn: current ?? graph.chapters.find((c) => count(c.id) > 0)?.id ?? null,
  };
}
