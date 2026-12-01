/**
 * A training day's learn outlook (R-269 to R-273, R-145): each active
 * repertoire's learning, worked out once per day. Each repertoire learns
 * one chapter at a time: the day's focus when it names the repertoire,
 * else its chapter in progress, else its next chapter in chapter order
 * with untracked moves; whether it may be learned now is `chapterStates`'s
 * (`chapter-learning.ts`), and a session of it teaches the whole chapter.
 * Each repertoire's chapters are answered from one walk of its graph.
 *
 * What a learn session teaches, where learning starts, the next repertoire
 * (R-239, R-273), the chapter one repertoire would learn and each of its
 * chapters' answers are all reads of the one outlook, so the hero, Today's
 * rows, the repertoire page and the training screen agree.
 */
import { refuse } from '../result';
import { allowanceLeft, dailyLimit, type Allowance } from './allowance';
import {
  CHAPTER_REFUSALS,
  chapterStates,
  type ChapterLearnState,
  type InProgressRefusal,
} from './chapter-learning';
import { learnPlan, type LearnFocus, type LearnLine } from './learn-plan';
import type { TrainingRepertoire } from './scope';

/**
 * What learning reads of a training day: the repertoires, the tracked keys,
 * the Allowance and the open chapters, never how a key entered, the
 * Reviews nor the session size. A day is plain, unchanging data: its
 * outlook is kept by identity.
 */
export interface LearnDay {
  /** The repertoires in scope, in learn order (R-145), paused ones included. */
  readonly repertoires: readonly TrainingRepertoire[];
  /** Tracked keys: a Review exists, learn pass finished or skipped (R-181). */
  readonly tracked: ReadonlySet<string>;
  /**
   * The day's Allowance: the player's default and each repertoire's own
   * chapters a day, and the chapters each started so far today (R-269).
   */
  readonly allowance: Allowance;
  /** The open chapter by repertoire id (R-270), as stored. */
  readonly openChapters: ReadonlyMap<string, string>;
  /** One chapter to learn instead of the next in order (R-272). */
  readonly focus?: LearnFocus;
}

/** Where learning stands: the learn mode's start states (decision 11). */
export type LearnStart =
  /** A chapter may be learned now: something to drill. */
  | { readonly kind: 'drill' }
  /** Moves left but no chapter may start today (R-269). */
  | { readonly kind: 'limitReached' }
  /**
   * The chapter asked for waits: another chapter is in progress (R-270);
   * the refusal names it.
   */
  | { readonly kind: 'chapterInProgress'; readonly refusal: InProgressRefusal }
  /** Every move in scope learned, or nothing in scope. */
  | { readonly kind: 'nothingLeft' };

/** One repertoire's learning today, answered alone. */
interface RepertoireOutlook {
  readonly repertoireId: string;
  /** Some chapter has untracked moves, whatever the Allowance; false when paused. */
  readonly movesLeft: boolean;
  /** The chapter a session of it teaches (focus, else `toLearn`); null when none. */
  readonly chapterId: string | null;
  /** Whether that chapter may be learned now; null without one. */
  readonly decision: ChapterLearnState | null;
  /** `chapterStates` of each of its chapters, by id; none when paused. */
  readonly states: ReadonlyMap<string, ChapterLearnState>;
  /** The lines it would teach now: the chapter's, when it may be learned. */
  readonly lines: readonly LearnLine[];
}

/** The repertoire and chapter a learn session teaches (R-239, R-273). */
export interface NextLearn {
  readonly repertoireId: string;
  readonly chapterId: string;
}

/** A day's learning: each repertoire's, and the session's they decide. */
interface LearnOutlook {
  /** Each repertoire of the day, in learn order. */
  readonly repertoires: readonly RepertoireOutlook[];
  /**
   * What a learn session teaches: the focus's repertoire, else the first in
   * learn order with a chapter it may learn (R-239, R-273), and that
   * chapter; null when it teaches nothing.
   */
  readonly next: NextLearn | null;
  /** The lines a learn session teaches: the `next` chapter's. */
  readonly lines: readonly LearnLine[];
  /** Where a learn session starts. */
  readonly start: LearnStart;
}

const NOTHING_LEFT: LearnStart = { kind: 'nothingLeft' };
const LIMIT_REACHED: LearnStart = { kind: 'limitReached' };
const NOTHING_NEW: ChapterLearnState = refuse(CHAPTER_REFUSALS.nothingNew);

/** The new moves in `lines`. */
export const newKeys = (lines: readonly LearnLine[]): string[] =>
  lines.flatMap((line) =>
    line.steps.filter((step) => step.kind === 'new').map((step) => step.key),
  );

/** A paused repertoire: it learns nothing (R-46). */
const pausedOutlook = (repertoireId: string): RepertoireOutlook => ({
  repertoireId,
  movesLeft: false,
  chapterId: null,
  decision: null,
  states: new Map(),
  lines: [],
});

/** `repertoire`'s outlook on `day`, under the day's focus when it names it. */
function repertoireOutlook(
  day: LearnDay,
  repertoire: TrainingRepertoire,
): RepertoireOutlook {
  if (!repertoire.active) return pausedOutlook(repertoire.id);
  const { states, toLearn } = chapterStates({
    graph: repertoire.graph,
    repertoireId: repertoire.id,
    tracked: day.tracked,
    open: day.openChapters,
    startsLeft: allowanceLeft(day.allowance, repertoire.id),
  });
  const chapterId = focusIn(day, repertoire.id) ?? toLearn;
  const base = { repertoireId: repertoire.id, movesLeft: toLearn !== null };
  if (chapterId === null)
    return { ...base, chapterId, decision: null, states, lines: [] };
  const decision = states.get(chapterId) ?? NOTHING_NEW;
  return {
    ...base,
    chapterId,
    decision,
    states,
    lines: decision.ok ? learnPlan(repertoire, day.tracked, chapterId) : [],
  };
}

/** The chapter the day's focus names in `repertoireId`, if it names it. */
const focusIn = (day: LearnDay, repertoireId: string): string | undefined =>
  day.focus?.repertoireId === repertoireId ? day.focus.chapterId : undefined;

/** Where a learn session of one repertoire alone starts. */
function startOf(own: RepertoireOutlook): LearnStart {
  const { decision } = own;
  if (!own.movesLeft || decision === null) return NOTHING_LEFT;
  if (decision.ok) return { kind: 'drill' };
  switch (decision.refusal.reason) {
    case CHAPTER_REFUSALS.inProgress:
      return { kind: 'chapterInProgress', refusal: decision.refusal };
    case CHAPTER_REFUSALS.noneLeftToday:
      return LIMIT_REACHED;
    case CHAPTER_REFUSALS.nothingNew:
      return NOTHING_LEFT;
  }
}

/** The repertoire a session plans: the focus's, else the first that may learn. */
const sessionOf = (
  day: LearnDay,
  repertoires: readonly RepertoireOutlook[],
): RepertoireOutlook | undefined =>
  day.focus === undefined
    ? repertoires.find((r) => r.lines.length > 0)
    : repertoires.find((r) => r.repertoireId === day.focus?.repertoireId);

/**
 * Where a session starts: its repertoire's start. Unfocused without one,
 * limit reached when some repertoire has moves left but no chapter to
 * start today, else nothing left; a focus on a repertoire the day does not
 * hold has nothing left.
 */
function sessionStart(
  day: LearnDay,
  session: RepertoireOutlook | undefined,
  repertoires: readonly RepertoireOutlook[],
): LearnStart {
  if (session !== undefined) return startOf(session);
  if (day.focus !== undefined) return NOTHING_LEFT;
  return repertoires.some((r) => startOf(r).kind === 'limitReached')
    ? LIMIT_REACHED
    : NOTHING_LEFT;
}

/** The session's repertoire and chapter, when it teaches lines; else null. */
function nextOf(session: RepertoireOutlook | undefined): NextLearn | null {
  if (session === undefined || session.lines.length === 0) return null;
  const { repertoireId, chapterId } = session;
  return chapterId === null ? null : { repertoireId, chapterId };
}

function outlookOf(day: LearnDay): LearnOutlook {
  const repertoires = day.repertoires.map((r) => repertoireOutlook(day, r));
  const session = sessionOf(day, repertoires);
  const lines = session?.lines ?? [];
  return {
    repertoires,
    next: nextOf(session),
    lines,
    start: sessionStart(day, session, repertoires),
  };
}

const outlooks = new WeakMap<LearnDay, LearnOutlook>();

/** The learn outlook of `day`, worked out once per day object. */
export function learnOutlook(day: LearnDay): LearnOutlook {
  const known = outlooks.get(day);
  if (known !== undefined) return known;
  const outlook = outlookOf(day);
  outlooks.set(day, outlook);
  return outlook;
}

/**
 * What a learn session teaches: the first active repertoire, in learn
 * order (R-145), with a chapter it may learn now, and that chapter (R-273);
 * null when none has. An unscoped learn session teaches it alone (R-239).
 * With a focus, the focus's repertoire and chapter when it may be learned.
 */
export const nextLearn = (day: LearnDay): NextLearn | null =>
  learnOutlook(day).next;

/**
 * The lines a learn session teaches (R-269): the whole chapter the next
 * repertoire in learn order learns (R-239, R-273), or the day's focus
 * (R-272) when it may be learned.
 */
export const learnLines = (day: LearnDay): readonly LearnLine[] =>
  learnOutlook(day).lines;

/** The new moves a learn session would teach now: none when no chapter may be learned. */
export const toLearnCount = (day: LearnDay): number =>
  newKeys(learnLines(day)).length;

/**
 * Where learning stands (decision 11): a chapter to drill, no chapter left
 * to start today (R-269), the chapter asked for waiting on another in
 * progress (R-270), or nothing left; in the focus only, when the day has
 * one (R-272).
 */
export const learnStart = (day: LearnDay): LearnStart =>
  learnOutlook(day).start;

/** One repertoire's outlook on `day`; undefined when the day does not hold it. */
const ownOutlook = (
  day: LearnDay,
  repertoireId: string,
): RepertoireOutlook | undefined =>
  learnOutlook(day).repertoires.find((r) => r.repertoireId === repertoireId);

/**
 * One repertoire's learning today, every part from its one outlook so
 * they agree: Today's row, the repertoire page's limit line and each of
 * its chapters' Learn chapter.
 */
export interface RepertoireLearning {
  /**
   * Where a learn session of it alone starts, in the day's focus when it
   * names it; nothing left when paused or not held.
   */
  readonly start: LearnStart;
  /**
   * The chapter a session of it alone teaches (R-273): the day's focus when
   * it names it, else its chapter in progress, else its next with
   * untracked moves; null when none, paused or not held.
   */
  readonly chapterId: string | null;
  /**
   * Each of its chapters with whether it may be learned now (R-270,
   * R-275), by id; empty when paused or not held.
   */
  readonly learnStates: Readonly<Record<string, ChapterLearnState>>;
  /** Its chapters a day (R-238, R-269), for the line that says the limit. */
  readonly chaptersPerDay: number;
  /**
   * Its chapters for today are used while moves are left (decision 11):
   * `start` is limit reached. Then each chapter with new moves is refused
   * for the day's limit, so the limit line speaks for all of them.
   */
  readonly limitReached: boolean;
}

/** `repertoireId`'s learning on `day`, from its one outlook. */
export function repertoireLearning(
  day: LearnDay,
  repertoireId: string,
): RepertoireLearning {
  const own = ownOutlook(day, repertoireId);
  const start = own === undefined ? NOTHING_LEFT : startOf(own);
  return {
    start,
    chapterId: own?.chapterId ?? null,
    learnStates: Object.fromEntries(own?.states ?? []),
    chaptersPerDay: dailyLimit(day.allowance, repertoireId),
    limitReached: start.kind === 'limitReached',
  };
}
