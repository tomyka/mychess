import 'server-only';
// The suggestion to move a pace up or down (#483, R-307): read for Today
// from the player's last seven days of answers. The rules are chess's
// (paceHint, hintQuiet); this file loads the facts they take. Never applied
// here: accepting is a separate, explicit action.
import { hintQuiet, paceHint, settingsOf, type PaceHint } from '@mychess/chess';
import { paceWeek } from '@mychess/db';
import type { Account } from '@mychess/domain';
import { getDb } from './db';
import { todaySummary } from './training';

/**
 * The pace to suggest to `account` now, or null: none on a custom pace, in
 * the week after the player dealt with one or changed their numbers, or
 * when the week was neither easy nor hard.
 */
export async function currentPaceHint(
  account: Account,
  now: Date = new Date(),
): Promise<PaceHint | null> {
  const { pace, catchUpDays } = await todaySummary(account);
  if (pace === 'custom') return null;
  const week = await paceWeek(getDb(), account.id, now);
  if (hintQuiet(week.hintAt, now)) return null;
  return paceHint({
    pace,
    days: week.days,
    budget: settingsOf(pace).reviewBudget,
    catchUpDays,
  });
}
