/**
 * Training over a player's repertoires and Reviews (ADR-0004): the module's
 * whole interface. Every function is pure, takes the time it needs and
 * returns new values; the caller stores the Reviews it gets back.
 *
 * The lifecycle of a player move, in the only order these functions allow:
 *
 * 1. `learnPlan` (through `learnLines`) offers it as a new move of the one
 *    variation a learn session teaches: active repertoires only (R-46), one
 *    Review per key (R-53), the whole variation once `variationStates` lets it
 *    start or continue (`variation-learning.ts`, R-269, R-270) within the
 *    repertoire's variations a day (`allowance.ts`).
 * 2. `startLearn` and `learnStep` run its learn pass (R-55): arrow shown, then
 *    asked blind; a wrong answer shows the arrow again. The `learned` state
 *    carries the move's first Review, due the next day. `startReview` is
 *    exported for the server, which records a learn pass the browser
 *    finished (S6 decision 1).
 * 3. `buildQueue` offers it again when its Review is Due; `grade` records the
 *    drill: a pass, or a Lapse (a wrong move, or a hint, R-61). A Lapse brings
 *    the move back within minutes the same day (R-78); "continue" offers it
 *    again once it is Due.
 * 4. `mastered` (a set of moves, a line or a variation), `allTracked` (a
 *    whole repertoire, R-129) read progress
 *    (R-56). Reconciliation after a coach edit or an unlink (R-23, R-44) is
 *    the training day reading the live moves, not a step of its own (#452).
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
 * start, variation to learn, variations' answers and limit
 * (`repertoireLearning`), the next repertoire and variation (`nextLearn`,
 * R-239, R-273), what a learn session teaches and where it starts. The
 * training day
 * (`training-day.ts`) reads a player's snapshot: the allowance and open
 * variations, what is due, when the next Review is, the progress and the
 * screen training starts on, and catches a day up with moves learned in
 * the browser (`withTracked`), opening their variations. `twoAnswers` names the
 * other answers the player's repertoires give (R-54).
 *
 * The ts-fsrs scheduler stays behind this interface (`schedule.ts`).
 */
export { askLearn, learnStep, startLearn } from './learn';
export { allTracked, mastered, masteredShare } from './progress';
export { skippedLearnPass } from './move-state';
export type { TrackedReview } from './move-state';
export {
  isUnstarted,
  percentLearned,
  progressOf,
  repertoireStanding,
  standingOf,
  totalMoves,
} from './coach-progress';
export type {
  VariationProgress,
  ProgressCounts,
  RepertoireProgress,
  Standing,
} from './coach-progress';
export {
  allowanceOf,
  VARIATIONS_PER_DAY,
  DEFAULT_VARIATIONS_PER_DAY,
  startedTodayIn,
} from './allowance';
export type { Allowance } from './allowance';
export {
  VARIATION_REFUSALS,
  variationOpenedBy,
  variationOpeningKeys,
  variationOwnKeys,
  completedOpenVariations,
  isVariationComplete,
} from './variation-learning';
export type {
  VariationLearnState,
  VariationRefusal,
  InProgressRefusal,
} from './variation-learning';
export { buildQueue, QUEUE_LIMITS, reviewLimits } from './queue';
export type { QueueItem } from './queue';
export { DAY_MS, grade, practiceLapse, startReview } from './schedule';
export { canPractise, practiceItems } from './practice';
export {
  canSelfTest,
  prepCheckItems,
  selfTestItems,
  selfTestScore,
} from './self-test';
export type { MissedMove, SelfTestScore } from './self-test';
export {
  catchUpDays,
  forecast,
  FORECAST_DAYS,
  forecastAhead,
  learningHeld,
  reviewedToday,
} from './budget';
export type { AheadBudget } from './budget';
export {
  DEFAULT_PACE,
  isPaceId,
  PACE_IDS,
  PACES,
  paceForRating,
  paceOf,
  settingsOf,
} from './pace';
export {
  hintQuiet,
  PACE_ANSWER_KINDS,
  PACE_WEEK_DAYS,
  paceHint,
  restartsPaceWeek,
  weekDays,
} from './pace-hint';
export type { PaceAnswer, PaceHint, WeekDay } from './pace-hint';
export type { PaceChoice, PaceId } from './pace';
export type { Outcome, ReviewState } from './schedule';
export { repertoireKeys } from './scope';
export type { Scope, TrainingRepertoire } from './scope';
export { reviewStateSchema } from './stored-review';
export type { LearnFocus, LearnLine, LearnPlanStep } from './learn-plan';
export {
  advanceLearn,
  autoplaying,
  currentLearnStep,
  followsAnswer,
  inLeadIn,
  leadOf,
  playLearn,
  startLearnSession,
} from './learn-session';
export type {
  LearnSessionOptions,
  LearnSessionState,
  LearnTransition,
} from './learn-session';
export {
  answerReview,
  endReviewSession,
  hintReview,
  nextReview,
  reviewCounts,
  reviewProgress,
  startReviewSession,
} from './review-session';
export type {
  ReviewEmit,
  ReviewItemView,
  ReviewSessionState,
  ReviewTransition,
  ReviewBounds,
  SessionMode,
} from './review-session';
export {
  learnLines,
  newKeys,
  nextLearn,
  repertoireLearning,
  toLearnCount,
} from './learn-outlook';
export type { NextLearn, RepertoireLearning } from './learn-outlook';
export { repertoireDeadline } from './deadline-outlook';
export type { DeadlineOutlook, DeadlineRaise } from './deadline-outlook';
export { dayFromPlain, dayToPlain } from './plain-day';
export type { PlainDay } from './plain-day';
export { coverOf, firstMistake, gameTrace } from './game-trace';
export { coverFingerprint } from './cover-fingerprint';
export type {
  Cover,
  GameMistake,
  GameTrace,
  TracePosition,
} from './game-trace';
export { gameGaps, gapLines } from './game-gaps';
export type { GameGap, GapGame, GapMistake } from './game-gaps';
export type { LineTo } from './line-to';
export { NO_PRIORITY, weightedCounts } from './game-priority';
export type { GameCount, ReviewPriority } from './game-priority';
export {
  dueReviews,
  fromGamesCount,
  nextDue,
  startState,
  trainingCounts,
  trainingProgress,
  dayStanding,
  withTracked,
} from './training-day';
export type {
  TrackedMove,
  StartState,
  TrainingCounts,
  TrainingDay,
  TrainingMode,
  TrainingProgress,
  DayStanding,
} from './training-day';
export { todayAction, todayRows, trackedReviews } from './today-rows';
export type { TodayAction, TodayRow } from './today-rows';
export { twoAnswers } from './answers';
