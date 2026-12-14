import 'server-only';
// The deadline estimate of an assigned repertoire (R-317): chess decides it
// from the training day (repertoireDeadline); here it is kept only when it
// is late, as nothing is shown in time.
import { repertoireDeadline, type TrainingDay } from '@mychess/chess';
import type { AccountRepertoire } from '@mychess/db';
import { vilniusDay } from '@mychess/domain';
import type { LateDeadline } from '../lib/repertoire-training';

/**
 * `repertoireId`'s estimate on `day` when it is late, or never at 0 a day;
 * null without a deadline or in time. Days are Vilnius days: there is no
 * per-account time zone (R-51).
 */
export function lateDeadline(
  day: TrainingDay,
  repertoireId: string,
  deadline: string | null,
  now: Date,
): LateDeadline | null {
  if (deadline === null) return null;
  const outlook = repertoireDeadline(
    day,
    repertoireId,
    deadline,
    vilniusDay(now),
  );
  return outlook.kind === 'onTime' ? null : outlook;
}

/** The effective deadline of `repertoire` when it is an assignment, else null (R-16, R-134). */
export const deadlineOf = (repertoire: AccountRepertoire): string | null =>
  repertoire.kind === 'assigned' ? repertoire.deadline : null;
