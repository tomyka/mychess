/**
 * A player's training settings (R-300 to R-303, R-205, R-238, R-269): the
 * review budget, the break, the learning hold, the default variations a day and the arrows on their account (S6
 * decision 8), and each repertoire's own variations a day. One read for
 * Settings and one atomic save; the acting player is always the session
 * account.
 */
import type { Side } from '@mychess/chess';
import {
  DEFAULT_TRAINING_SETTINGS,
  trainingSettingsSchema,
  type PlayerTrainingSettings,
  type TrainingSettings,
} from '@mychess/domain';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { REPEATABLE_READ, type Executor } from '../client';
import { accounts } from '../schema';
import { repertoireTrainingSettings } from '../training-schema';
import { trainedRepertoireRows } from './entries';

/**
 * The settings on the player's account; the defaults for an account that
 * does not exist. For the snapshot and the read below; not exported from
 * the package index.
 */
export async function accountSettings(
  db: Executor,
  playerId: string,
): Promise<TrainingSettings> {
  const [row] = await db
    .select({
      reviewBudget: accounts.reviewBudget,
      breakEvery: accounts.breakEvery,
      learningHold: accounts.learningHold,
      variationsPerDay: accounts.variationsPerDay,
      learnArrows: accounts.learnArrows,
    })
    .from(accounts)
    .where(eq(accounts.id, playerId));
  return row === undefined
    ? DEFAULT_TRAINING_SETTINGS
    : trainingSettingsSchema.parse(row);
}

const numberRowsSchema = z.array(
  z.object({ repertoireId: z.string(), variationsPerDay: z.number().int() }),
);

/**
 * The player's own variations a day for those of `trained` they set one for
 * (R-238, R-269). For the snapshot and the read below, which have read
 * what the player trains already; not exported from the package index.
 */
export async function ownVariationsPerDay(
  db: Executor,
  playerId: string,
  trained: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const rows = numberRowsSchema.parse(
    await db
      .select({
        repertoireId: repertoireTrainingSettings.repertoireId,
        variationsPerDay: repertoireTrainingSettings.variationsPerDay,
      })
      .from(repertoireTrainingSettings)
      .where(eq(repertoireTrainingSettings.playerId, playerId)),
  );
  return new Map(
    rows
      .filter((r) => trained.has(r.repertoireId))
      .map((r) => [r.repertoireId, r.variationsPerDay]),
  );
}

/** A repertoire the player trains, as Settings lists its own variations a day (R-238, R-269). */
export interface SettingsRepertoire {
  readonly id: string;
  readonly name: string;
  readonly side: Side;
  /** Its assignment is paused (R-46): listed all the same. */
  readonly paused: boolean;
  /** Its own number, or null for the player's default. */
  readonly variationsPerDay: number | null;
}

/** The player's training settings as Settings shows them. */
export interface TrainingSettingsView {
  readonly settings: TrainingSettings;
  /** Every repertoire the player trains, paused ones too, in learn order (R-145). */
  readonly repertoires: SettingsRepertoire[];
}

/**
 * The player's settings and every repertoire they train, own and assigned,
 * paused ones too, in learn order (R-145), each with its own variations a
 * day or null (R-238, R-269). One snapshot; no graph or Review is read.
 */
export function trainingSettings(
  db: Executor,
  playerId: string,
): Promise<TrainingSettingsView> {
  return db.transaction(async (tx) => {
    const trained = await trainedRepertoireRows(tx, playerId);
    const own = await ownVariationsPerDay(
      tx,
      playerId,
      new Set(trained.map((r) => r.id)),
    );
    return {
      settings: await accountSettings(tx, playerId),
      repertoires: trained.map(({ id, name, side, active }) => ({
        id,
        name,
        side,
        paused: !active,
        variationsPerDay: own.get(id) ?? null,
      })),
    };
  }, REPEATABLE_READ);
}

/** Sets one repertoire's number, or deletes it for null (the default applies). */
async function writeNumber(
  tx: Executor,
  row: { playerId: string; repertoireId: string; now: Date },
  variationsPerDay: number | null,
): Promise<void> {
  const { playerId, repertoireId, now } = row;
  if (variationsPerDay === null) {
    await tx
      .delete(repertoireTrainingSettings)
      .where(
        and(
          eq(repertoireTrainingSettings.playerId, playerId),
          eq(repertoireTrainingSettings.repertoireId, repertoireId),
        ),
      );
    return;
  }
  await tx
    .insert(repertoireTrainingSettings)
    .values({ playerId, repertoireId, variationsPerDay, updatedAt: now })
    .onConflictDoUpdate({
      target: [
        repertoireTrainingSettings.playerId,
        repertoireTrainingSettings.repertoireId,
      ],
      set: { variationsPerDay, updatedAt: now },
    });
}

/** Whether the four numbers a pace sets are as they were. */
const sameNumbers = (a: TrainingSettings, b: PlayerTrainingSettings): boolean =>
  a.reviewBudget === b.reviewBudget &&
  a.breakEvery === b.breakEvery &&
  a.learningHold === b.learningHold &&
  a.variationsPerDay === b.variationsPerDay;

/**
 * Stores the player's settings, already parsed with parseTrainingSettings,
 * in one transaction: the limits and the arrows on the account, and each
 * repertoire's own number (R-238), a number set and null deleted (the
 * default applies). A repertoire the player does not train is ignored; one
 * the save does not name keeps its number. A failed write saves nothing.
 */
export async function saveTrainingSettings(
  db: Executor,
  playerId: string,
  settings: PlayerTrainingSettings,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await accountSettings(tx, playerId);
    await tx
      .update(accounts)
      .set({
        // New numbers start a new week for the suggestion to move a pace (R-307).
        ...(sameNumbers(before, settings) ? {} : { paceHintAt: now }),
        reviewBudget: settings.reviewBudget,
        breakEvery: settings.breakEvery,
        learningHold: settings.learningHold,
        variationsPerDay: settings.variationsPerDay,
        learnArrows: settings.learnArrows,
        updatedAt: now,
      })
      .where(eq(accounts.id, playerId));
    const trained = new Set(
      (await trainedRepertoireRows(tx, playerId)).map((r) => r.id),
    );
    for (const [
      repertoireId,
      variationsPerDay,
    ] of settings.ownVariationsPerDay) {
      if (!trained.has(repertoireId)) continue;
      await writeNumber(tx, { playerId, repertoireId, now }, variationsPerDay);
    }
  });
}
