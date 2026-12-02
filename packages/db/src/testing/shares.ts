/**
 * One share added or ended in a fixture or the persona seed, through the
 * owner's own `setShares` (R-42): the coaches it is shared with now, plus
 * or minus one, so the domain decides it as it would for the owner.
 */
import { ok, refuse, type Result, type ShareRefusal } from '@mychess/domain';
import type { Executor } from '../client';
import { setShares, sharedCoachIds } from '../shares';

/** A share's three parts and when it is changed. */
export interface ShareChange {
  readonly ownerId: string;
  readonly repertoireId: string;
  readonly coachId: string;
  readonly now: Date;
}

/** Shares the owner's repertoire with one more coach; refused as setShares refuses it. */
export async function shareRepertoire(
  db: Executor,
  change: ShareChange,
): Promise<Result<undefined, ShareRefusal>> {
  const current = await sharedCoachIds(db, change.ownerId, change.repertoireId);
  const set = await setShares(db, {
    ownerId: change.ownerId,
    repertoireId: change.repertoireId,
    coachIds: [...current, change.coachId],
    now: change.now,
  });
  if (!set.ok) return set;
  return set.value.refusal === undefined
    ? ok()
    : refuse(set.value.refusal.reason);
}

/** Ends the owner's share with one coach, and that coach's notes on it (R-124). */
export async function unshareRepertoire(
  db: Executor,
  change: ShareChange,
): Promise<Result<undefined, ShareRefusal>> {
  const current = await sharedCoachIds(db, change.ownerId, change.repertoireId);
  const set = await setShares(db, {
    ownerId: change.ownerId,
    repertoireId: change.repertoireId,
    coachIds: current.filter((coachId) => coachId !== change.coachId),
    now: change.now,
  });
  return set.ok ? ok() : set;
}
