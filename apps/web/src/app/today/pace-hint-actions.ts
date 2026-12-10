'use server';

import { settingsOf } from '@mychess/chess';
import {
  markPaceHint,
  saveTrainingSettings,
  trainingSettings,
} from '@mychess/db';
import { refresh } from 'next/cache';
import { getDb } from '../../server/db';
import { currentPaceHint } from '../../server/pace-hint';
import { requireOnboarded } from '../../server/session';

/**
 * Takes the suggested pace (R-307): the numbers of the pace the server
 * suggests now, not one the browser names, so a stale card cannot set any
 * other. The player's arrows and each repertoire's own variations a day are
 * kept. Nothing changes when no pace is suggested any more.
 */
export async function acceptPaceHintAction(): Promise<void> {
  const account = await requireOnboarded();
  const now = new Date();
  const hint = await currentPaceHint(account, now);
  if (hint !== null) {
    const { settings } = await trainingSettings(getDb(), account.id);
    await saveTrainingSettings(
      getDb(),
      account.id,
      { ...settings, ...settingsOf(hint.to), ownVariationsPerDay: new Map() },
      now,
    );
  }
  refresh();
}

/** Sets the suggestion aside (R-307): the next one waits a week. */
export async function dismissPaceHintAction(): Promise<void> {
  const account = await requireOnboarded();
  await markPaceHint(getDb(), account.id, new Date());
  refresh();
}
