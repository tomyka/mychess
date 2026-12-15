/**
 * What the suggestion to move a pace up or down reads (R-307): the player's
 * answers on each of the seven days before today, from the log of their own
 * results, and when they last answered or set aside a suggestion.
 */
import { DAY_MS, type WeekDay } from '@mychess/chess';
import { daysBetween, dayStart } from '@mychess/domain';
import { and, eq, gte, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from '../client';
import { accounts } from '../schema';
import { reviewResults } from '../training-schema';

/** The days of the week the suggestion looks at. */
const WEEK_DAYS = 7;

const weekRowsSchema = z.array(
  z.object({ kind: z.enum(['pass', 'lapse', 'hint']), answeredAt: z.date() }),
);

const hintAtSchema = z.array(z.object({ hintAt: z.date().nullable() }));

export interface PaceWeek {
  /** The seven days before today, oldest first. */
  readonly days: readonly WeekDay[];
  /** When the player last accepted or set aside a suggestion, or null. */
  readonly hintAt: Date | null;
}

/**
 * The answers of each of the seven days before today (the player's day,
 * R-146), right ones counted apart: a pass is right, a lapse or a hint is
 * not. Only results that were applied count, as a duplicate or a held move's
 * is not an answer to a Review of the player's.
 */
async function weekOf(
  db: Executor,
  playerId: string,
  now: Date,
): Promise<WeekDay[]> {
  const today = dayStart(now);
  const rows = weekRowsSchema.parse(
    await db
      .select({
        kind: reviewResults.kind,
        answeredAt: reviewResults.answeredAt,
      })
      .from(reviewResults)
      .where(
        and(
          eq(reviewResults.playerId, playerId),
          eq(reviewResults.applied, true),
          inArray(reviewResults.kind, ['pass', 'lapse', 'hint']),
          gte(
            reviewResults.answeredAt,
            new Date(today.getTime() - (WEEK_DAYS + 1) * DAY_MS),
          ),
          lt(reviewResults.answeredAt, today),
        ),
      ),
  );
  const answers = new Array<number>(WEEK_DAYS).fill(0);
  const passes = new Array<number>(WEEK_DAYS).fill(0);
  for (const { kind, answeredAt } of rows) {
    const index = WEEK_DAYS - daysBetween(answeredAt, now);
    if (index < 0 || index >= WEEK_DAYS) continue;
    answers[index] = (answers[index] ?? 0) + 1;
    if (kind === 'pass') passes[index] = (passes[index] ?? 0) + 1;
  }
  return answers.map((count, i) => ({
    answers: count,
    passes: passes[i] ?? 0,
  }));
}

/** The week behind a suggestion, and when the last one was dealt with. */
export async function paceWeek(
  db: Executor,
  playerId: string,
  now: Date,
): Promise<PaceWeek> {
  const [account] = hintAtSchema.parse(
    await db
      .select({ hintAt: accounts.paceHintAt })
      .from(accounts)
      .where(eq(accounts.id, playerId)),
  );
  return {
    days: await weekOf(db, playerId, now),
    hintAt: account?.hintAt ?? null,
  };
}

/** Notes that the player dealt with a suggestion now: the next one waits a week. */
export async function markPaceHint(
  db: Executor,
  playerId: string,
  now: Date,
): Promise<void> {
  await db
    .update(accounts)
    .set({ paceHintAt: now })
    .where(eq(accounts.id, playerId));
}
