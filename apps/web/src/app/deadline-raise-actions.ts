'use server';

// The one tap of R-317: raise an assignment's own variations a day just
// enough to finish learning it by its deadline, at most 5.
import { saveTrainingSettings, trainingSettings } from '@mychess/db';
import { parseTrainingSettings } from '@mychess/domain';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { getDb } from '../server/db';
import { currentLateDeadline } from '../server/deadline-raise';
import { requireOnboarded } from '../server/session';

const repertoireIdSchema = z.uuid();

/**
 * Sets the repertoire's own variations a day (R-269) to the raise the
 * server's estimate names now (chess's repertoireDeadline), never a number
 * the browser sends: the stored settings with that one number, parsed by
 * the Settings rule and saved as Settings saves them. Nothing changes when
 * the estimate is in time, already at 5 a day, or the repertoire is not
 * one of the player's assignments.
 */
export async function raiseForDeadlineAction(
  repertoireId: unknown,
): Promise<void> {
  const account = await requireOnboarded();
  const id = repertoireIdSchema.safeParse(repertoireId);
  if (!id.success) return;
  const raise = (await currentLateDeadline(account, id.data))?.raise ?? null;
  if (raise !== null) await saveOwnNumber(account.id, id.data, raise.perDay);
  refresh();
}

/** The stored settings with `repertoireId`'s own number, parsed and saved as Settings does. */
async function saveOwnNumber(
  accountId: string,
  repertoireId: string,
  perDay: number,
): Promise<void> {
  const { settings } = await trainingSettings(getDb(), accountId);
  const parsed = parseTrainingSettings({
    ...settings,
    ownVariationsPerDay: [[repertoireId, perDay]],
  });
  if (parsed.ok)
    await saveTrainingSettings(getDb(), accountId, parsed.value, new Date());
}
