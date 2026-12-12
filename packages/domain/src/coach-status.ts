/**
 * What a coach's status line and progress row say of an assignment
 * (R-231, R-155): which status flags are on and in what order, which word
 * a row leads with, and what is said of the deadline. The UI maps these to
 * words, pills and tones.
 */
import {
  isUnstarted,
  percentLearned,
  type ProgressCounts,
} from '@mychess/chess';
import type { DatedAssignmentStatus } from './assignment';
import { deadlineNearness } from './coach-attention';
import type { LiveStatus } from './deadline';

/** The status flags a coach row can lead with, in the order they win. */
export const STATUS_FLAGS = ['overdue', 'paused', 'done'] as const;

export type StatusFlag = (typeof STATUS_FLAGS)[number];

/** An assignment's status flags, as a row's status or a player's summary. */
export type StatusFlags = Readonly<Record<StatusFlag, boolean>>;

/** The flags of `status` that are on, in the order they win (R-231). */
export const statusFlagsOn = (status: StatusFlags): StatusFlag[] =>
  STATUS_FLAGS.filter((flag) => status[flag]);

/**
 * What a coach progress row leads with: a status flag, "Nothing to learn",
 * "Not started" with the moves, or the share learned with the counts.
 */
export type CoachStatusWord =
  | { readonly kind: 'status'; readonly flag: StatusFlag }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'notStarted'; readonly moves: number }
  | {
      readonly kind: 'counts';
      readonly percent: number;
      readonly counts: ProgressCounts;
    };

/**
 * Which word wins on a coach progress row (R-231, #381 sign-off): the
 * first status flag on (Overdue, Paused, Done), else "Nothing to learn"
 * for an empty repertoire, else "Not started" when nothing is started,
 * else the share learned. `status` is null where the row says its status
 * elsewhere, and the counts alone decide.
 */
export function coachStatusWord(
  counts: ProgressCounts,
  status: StatusFlags | null,
): CoachStatusWord {
  const [flag] = status === null ? [] : statusFlagsOn(status);
  if (flag !== undefined) return { kind: 'status', flag };
  const percent = percentLearned(counts);
  if (percent === null) return { kind: 'nothing' };
  if (isUnstarted(counts))
    return { kind: 'notStarted', moves: counts.notStarted };
  return { kind: 'counts', percent, counts };
}

/**
 * What of a row's status the line shows: a live assignment's facts, or
 * null for a row with no status (a share) or a fork, which has no deadline
 * or done of its own (R-155).
 */
export function liveStatus(
  status: DatedAssignmentStatus | null,
): LiveStatus | null {
  if (status === null || status.forked) return null;
  const { deadline, overdue, paused, done } = status;
  return { deadline, overdue, paused, done };
}

/**
 * What a status line says of a deadline: nothing, "No deadline", or the
 * date with the days to it. `near` is the due tone; `settled` is a done or
 * overdue assignment, whose date stands alone.
 */
export type DeadlineStatus =
  | { readonly kind: 'unshown' }
  | { readonly kind: 'noDeadline' }
  | {
      readonly kind: 'dated';
      readonly deadline: string;
      readonly days: number;
      readonly near: boolean;
      readonly settled: boolean;
    };

/**
 * The deadline of `status` on `today` (`YYYY-MM-DD`, Vilnius): with none,
 * nothing once done or overdue, else "No deadline". With one, the days to
 * it and whether it is in the due tone: near (deadlineNearness, R-229) and
 * neither done nor overdue (R-231).
 */
export function deadlineStatus(
  status: Pick<LiveStatus, 'deadline' | 'overdue' | 'done'>,
  today: string,
): DeadlineStatus {
  const { deadline, overdue, done } = status;
  const settled = done || overdue;
  if (deadline === null) return { kind: settled ? 'unshown' : 'noDeadline' };
  const { days, near } = deadlineNearness(deadline, today);
  return { kind: 'dated', deadline, days, near: near && !settled, settled };
}
