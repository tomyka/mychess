/**
 * What the suggestion to move a pace up or down reads (R-307): the player's
 * answers on each of the seven days before today, from the log of their own
 * results, and when they last answered or set aside a suggestion.
 */
import {
  DAY_MS,
  PACE_ANSWER_KINDS,
  PACE_WEEK_DAYS,
  weekDays,
  type WeekDay,
} from '@mychess/chess';
import { daysBetween, dayStart } from '@mychess/domain';
import { and, eq, gte, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from '../client';
import { accounts } from '../schema';
import { reviewResults } from '../training-schema';

const weekRowsSchema = z.array(
  z.object({ kind: z.enum(PACE_ANSWER_KINDS), answeredAt: z.date() }),
);

const hintAtSchema = z.array(z.object({ hintAt: z.date().nullable() }));

export interface PaceWeek {
  /** The seven days before today, oldest first. */
  readonly days: readonly WeekDay[];
  /** When the player last accepted or set aside a suggestion, or null. */
  readonly hintAt: Date | null;
}

/**
 * The week's days (chess's weekDays) from the player's answers before
 * today, each placed on its calendar day in the player's day (R-146). Only
 * results that were applied count, as a duplicate or a held move's is not
 * an answer to a Review of the player's. The window reaches a day further
 * back than the week so no answer of the week's first day is missed.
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
          inArray(reviewResults.kind, [...PACE_ANSWER_KINDS]),
          gte(
            reviewResults.answeredAt,
            new Date(today.getTime() - (PACE_WEEK_DAYS + 1) * DAY_MS),
          ),
          lt(reviewResults.answeredAt, today),
        ),
      ),
  );
  return weekDays(
    rows.map(({ kind, answeredAt }) => ({
      kind,
      daysAgo: daysBetween(answeredAt, now),
    })),
  );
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
