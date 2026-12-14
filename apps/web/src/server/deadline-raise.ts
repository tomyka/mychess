import 'server-only';
// What the one-tap raise of R-317 acts on: the session account's late
// estimate for one assignment now, so the number set is the server's,
// never one the browser names.
import type { Account } from '@mychess/domain';
import type { LateDeadline } from '../lib/repertoire-training';
import { deadlineOf, lateDeadline } from './deadline-late';
import { trainingDay } from './training';

/**
 * The session account's late estimate for `repertoireId`, from the
 * request's training day; null when it is not one of their assignments,
 * has no deadline or is in time.
 */
export async function currentLateDeadline(
  account: Account,
  repertoireId: string,
): Promise<LateDeadline | null> {
  const { repertoires, day, now } = await trainingDay(account);
  const repertoire = repertoires.find(({ id }) => id === repertoireId);
  if (repertoire === undefined) return null;
  return lateDeadline(day, repertoireId, deadlineOf(repertoire), now);
}
