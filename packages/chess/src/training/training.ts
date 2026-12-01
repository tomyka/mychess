/**
 * Training over a player's repertoires and Reviews (ADR-0004): the module's
 * whole interface. Every function is pure, takes the time it needs and
 * returns new values; the caller stores the Reviews it gets back.
 *
 * The lifecycle of a player move, in the only order these functions allow:
 *
 * 1. `learnPlan` (through `learnLines`) offers it as a new move of the one
 *    chapter a learn session teaches: active repertoires only (R-46), one
 *    Review per key (R-53), the whole chapter once `canLearn` lets it start
 *    or continue (`chapter-learning.ts`, R-269, R-270) within the
 *    repertoire's chapters a day (`allowance.ts`).
 * 2. `startLearn` and `learnStep` run its learn pass (R-55): arrow shown, then
 *    asked blind; a wrong answer shows the arrow again. The `learned` state
 *    carries the move's first Review, due the next day. `knowThis` (R-58)
 *    skips the pass for a move, a line or a chapter, with the same first
 *    Review. `startReview` is exported for the server, which records a learn
 *    pass the browser finished (S6 decision 1).
 * 3. `buildQueue` offers it again when its Review is Due; `grade` records the
 *    drill: a pass, or a Lapse (a wrong move, or a hint, R-61). A Lapse brings
 *    the move back within minutes the same day (R-78); "continue" offers it
 *    again once it is Due.
 * 4. `mastered` (a set of moves, a line or a chapter), `allTracked` (a
 *    whole repertoire, R-129) and `weakSpots` read
 *    progress (R-56); `reconcile` sorts the Reviews after a coach edit or an
 *    unlink (R-23, R-44).
 *
 * Two sessions drive the browser's training screens. The learn session
 * (`startLearnSession`, `playLearn`, `advanceLearn`, `currentLearnStep`)
 * plays a `learnPlan` line's learn pass, an arrows round then a blind
 * round (only the blind one with the arrows setting off, R-205: `askLearn`
 * starts each new move asked), and emits each new move once learned (R-144,
 * R-55). The review session
 * (`startReviewSession`, `answerReview`, `hintReview`, `nextReview`,
 * `reviewCounts`, `reviewProgress`) asks the queue's Reviews after their
 * line so far, chains into the next Due move of the same repertoire (R-143,
 * R-54), emits one outcome per ask (R-59, R-61) and asks a Lapse again once
 * its relearning step runs out (R-78). The learn outlook
 * (`learn-outlook.ts`) works out a day's learning once: each repertoire's
 * chapter to learn and each chapter's answer (`chapterLearnStates`,
 * `learnChapterOf`), the next repertoire (R-239, R-273), what a learn
 * session teaches and where it starts. The training day
 * (`training-day.ts`) reads a player's snapshot: the allowance and open
 * chapters, what is due, when the next Review is, the progress and the
 * screen training starts on, and catches a day up with moves learned in
 * the browser (`withLearned`), opening their chapters. `twoAnswers` names the
 * other answers the player's repertoires give (R-54); `learnAgainKeys` the
 * skipped moves "Learn again" returns (R-147).
 *
 * The ts-fsrs scheduler stays behind this interface (`schedule.ts`).
 */
export { askLearn, knowThis, learnStep, startLearn } from './learn';
export type { LearnEvent, LearnState } from './learn';
export { allTracked, mastered, reconcile, weakSpots } from './progress';
export type { Reconciliation, WeakSpot } from './progress';
export { moveState } from './move-state';
export type { MoveState, TrackedReview } from './move-state';
export {
  isUnstarted,
  percentLearned,
  progressOf,
  repertoireStanding,
  standingOf,
  totalMoves,
} from './coach-progress';
export type {
  ChapterProgress,
  LineProgress,
  ProgressCounts,
  RepertoireProgress,
  Standing,
} from './coach-progress';
export {
  allowanceLeft,
  allowanceOf,
  dailyLimit,
  CHAPTERS_PER_DAY,
  DEFAULT_CHAPTERS_PER_DAY,
  DEFAULT_NEW_PER_DAY,
  NEW_PER_DAY,
  startedTodayIn,
  withStarted,
} from './allowance';
export type { Allowance } from './allowance';
export {
  canLearn,
  CHAPTER_REFUSALS,
  chapterToLearn,
  inProgress,
  isChapterComplete,
  untrackedIn,
} from './chapter-learning';
export type {
  ChapterFacts,
  ChapterLearn,
  ChapterLearnState,
  ChapterRefusal,
} from './chapter-learning';
export { buildQueue, QUEUE_LIMITS } from './queue';
export type {
  Queue,
  QueueInput,
  QueueItem,
  QueueLimits,
  QueueRefusal,
} from './queue';
export { grade, startReview } from './schedule';
export type { Outcome, ReviewState } from './schedule';
export { repertoireKeys, trackedIn } from './scope';
export type { Scope, TrainingRepertoire } from './scope';
export { reviewStateSchema, unreviewed } from './stored-review';
export { lineTo } from './line-to';
export type { LineTo } from './line-to';
export { learnPlan } from './learn-plan';
export type {
  LearnFocus,
  LearnLine,
  LearnPlanStep,
  LearnStepKind,
} from './learn-plan';
export {
  advanceLearn,
  currentLearnStep,
  playLearn,
  startLearnSession,
} from './learn-session';
export type {
  LearnEmit,
  LearnRound,
  LearnSessionOptions,
  LearnSessionState,
  LearnTransition,
} from './learn-session';
export {
  answerReview,
  hintReview,
  nextReview,
  reviewCounts,
  reviewProgress,
  startReviewSession,
} from './review-session';
export type {
  ReviewEmit,
  ReviewItemView,
  ReviewPhase,
  ReviewSessionState,
  ReviewTransition,
  ReviewCounts,
  ReviewBounds,
  ReviewClock,
  ReviewProgress,
  Repeat,
} from './review-session';
export {
  chapterLearnStates,
  learnChapterOf,
  learnLines,
  learnStart,
  newKeys,
  nextLearnRepertoire,
  repertoireLearn,
  repertoireToLearn,
  toLearnCount,
} from './learn-outlook';
export type { LearnDay, LearnStart } from './learn-outlook';
export {
  dueByRepertoire,
  dueCount,
  dueReviews,
  nextDue,
  startState,
  trainingCounts,
  trainingProgress,
  dayStanding,
  withLearned,
} from './training-day';
export type {
  LearnedMove,
  RepertoireDue,
  StartState,
  TrainingCounts,
  TrainingDay,
  TrainingMode,
  TrainingProgress,
  DayStanding,
} from './training-day';
export { todayAction, todayRows, trackedReviews } from './today-rows';
export type { TodayAction, TodayRow } from './today-rows';
export { learnAgainKeys, twoAnswers } from './answers';
export type { OtherAnswer } from './answers';
