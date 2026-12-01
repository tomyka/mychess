/**
 * Chapter learning (R-269, R-270, R-271): a player learns one chapter of a
 * repertoire at a time. A chapter is in progress from its first move a
 * learn pass taught (the open chapter the training day holds) until it has
 * no untracked own-side moves; while it is, no other chapter of that
 * repertoire may start, and starting one uses a chapter of the day's
 * Allowance. The one place these rules live.
 */
import {
  isPlayerMove,
  moveKey,
  type RepertoireGraph,
} from '../repertoire/graph';
import { chapterWalks } from '../repertoire/walk';
import { ok, refuse, type Result } from '../result';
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

/**
 * The chapter's own moves no Review tracks, each once, in line order; none
 * for a chapter the graph does not hold.
 */
export const untrackedIn = (
  graph: RepertoireGraph,
  chapterId: string,
  tracked: ReadonlySet<string>,
): string[] =>
  scopeKeys({ kind: 'chapter', graph, chapterId }).filter(
    (key) => !tracked.has(key),
  );

/**
 * Whether the chapter has no untracked own move: its learning is complete
 * (R-270), whether its last move was learned or an edit removed it
 * (R-271). A chapter the graph does not hold is complete.
 */
export const isChapterComplete = (
  graph: RepertoireGraph,
  chapterId: string,
  tracked: ReadonlySet<string>,
): boolean => untrackedIn(graph, chapterId, tracked).length === 0;

/** A chapter's untracked own moves by id; 0 for one the graph does not hold. */
type UntrackedCount = (chapterId: string) => number;

/** `untrackedIn`'s count, walking only the chapter asked about. */
const countOne =
  (graph: RepertoireGraph, tracked: ReadonlySet<string>): UntrackedCount =>
  (chapterId) =>
    untrackedIn(graph, chapterId, tracked).length;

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
      const own = walks(c.id)
        .moves()
        .filter((m) => isPlayerMove(graph, m))
        .map((m) => moveKey(m.from, m.san));
      return [c.id, new Set(own.filter((key) => !tracked.has(key))).size];
    }),
  );
  return (chapterId) => counts.get(chapterId) ?? 0;
}

/** The open chapter of `repertoireId` while it has untracked moves; else null. */
function currentOf(
  count: UntrackedCount,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
): string | null {
  const chapterId = open.get(repertoireId);
  if (chapterId === undefined) return null;
  return count(chapterId) === 0 ? null : chapterId;
}

/**
 * The repertoire's chapter in progress: its open chapter while it has
 * untracked moves (R-270, R-271); else null. A chapter the graph no longer
 * holds has none.
 */
export const inProgress = (
  graph: RepertoireGraph,
  repertoireId: string,
  open: ReadonlyMap<string, string>,
  tracked: ReadonlySet<string>,
): string | null => currentOf(countOne(graph, tracked), repertoireId, open);

/** The chapter in progress, else the first in chapter order with untracked moves. */
const nextOf = (
  graph: RepertoireGraph,
  count: UntrackedCount,
  current: string | null,
): string | null =>
  current ?? graph.chapters.find((c) => count(c.id) > 0)?.id ?? null;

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
  const count = countOne(graph, tracked);
  return nextOf(graph, count, currentOf(count, repertoireId, open));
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

/** `canLearn` once the counts and the chapter in progress are known. */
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

/**
 * May the player learn `chapterId` now (R-269, R-270)? Nothing new
 * refuses first; the chapter in progress continues whatever the day's
 * limit; another chapter in progress refuses; a start needs a chapter
 * left today.
 */
export function canLearn(facts: ChapterFacts): ChapterLearnState {
  const { graph, repertoireId, chapterId, tracked, open, startsLeft } = facts;
  const count = countOne(graph, tracked);
  return decide(
    count,
    currentOf(count, repertoireId, open),
    chapterId,
    startsLeft,
  );
}

/** Every chapter of one repertoire, as chapter learning answers it today. */
export interface RepertoireChapters {
  /** `canLearn` of each chapter, by id in chapter order. */
  readonly states: ReadonlyMap<string, ChapterLearnState>;
  /** `chapterToLearn`: the chapter a learn session of it teaches, or null. */
  readonly toLearn: string | null;
}

/**
 * `canLearn` for every chapter of the repertoire and its `chapterToLearn`,
 * from one walk of the graph: what a training day reads for each
 * repertoire it holds, so the answers agree and the graph is walked once.
 */
export function chapterStates(
  facts: Omit<ChapterFacts, 'chapterId'>,
): RepertoireChapters {
  const { graph, repertoireId, tracked, open, startsLeft } = facts;
  const count = countAll(graph, tracked);
  const current = currentOf(count, repertoireId, open);
  return {
    states: new Map(
      graph.chapters.map((c) => [
        c.id,
        decide(count, current, c.id, startsLeft),
      ]),
    ),
    toLearn: nextOf(graph, count, current),
  };
}
