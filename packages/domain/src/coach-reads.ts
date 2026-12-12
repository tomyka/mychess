/**
 * The coach's reads of linked players, as the package entry point exports
 * them (index.ts re-exports this whole file): who may see what (Q26), the
 * Coach view and what a status line, a progress row and the dashboard say
 * of it (R-155, R-229, R-231).
 */
export {
  attentionOf,
  byAttention,
  deadlineNearness,
  nearestAssignment,
  playerSummary,
  type Attention,
  type PlayerSummary,
} from './coach-attention';
export {
  coachStatusWord,
  deadlineStatus,
  liveStatus,
  statusFlagsOn,
  type StatusFlag,
  type StatusFlags,
} from './coach-status';
export { playerPageCards, type RepertoireCard } from './coach-player-page';
export {
  coachViewOf,
  coachViewTag,
  columnTally,
  type CoachView,
} from './coach-view';
export {
  ACCESS_REFUSALS,
  canCoachSee,
  type AccessRefusal,
  type CoachAccessFacts,
  type CoachSubject,
} from './coach-access';
export {
  isCoachLinked,
  progressRepertoireIds,
  progressRepertoires,
  progressRepertoire,
  type CoachProgressFacts,
  type ProgressRepertoire,
  type ProgressSource,
  type SharedFork,
} from './coach-progress';
