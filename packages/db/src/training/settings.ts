/**
 * A player's training settings (R-62, R-146, R-205), stored on their account
 * (S6 decision 8). The acting player is always the session account.
 */
import {
  DEFAULT_TRAINING_SETTINGS,
  trainingSettingsSchema,
  type TrainingSettings,
} from '@mychess/domain';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from '../client';
import { accounts } from '../schema';
import { repertoireTrainingSettings } from '../training-schema';
import { trainingEntries } from './entries';

/** The player's settings; the defaults for an account that does not exist. */
export async function trainingSettings(
  db: Executor,
  playerId: string,
): Promise<TrainingSettings> {
  const [row] = await db
    .select({
      sessionSize: accounts.sessionSize,
      newPerDay: accounts.newPerDay,
      learnArrows: accounts.learnArrows,
    })
    .from(accounts)
    .where(eq(accounts.id, playerId));
  return row === undefined
    ? DEFAULT_TRAINING_SETTINGS
    : trainingSettingsSchema.parse(row);
}

/** The ids of the repertoires the player trains now, paused ones too. */
const trainedIds = async (
  db: Executor,
  playerId: string,
): Promise<Set<string>> =>
  new Set((await trainingEntries(db, playerId)).map((e) => e.repertoire.id));

const numberRowsSchema = z.array(
  z.object({ repertoireId: z.string(), newPerDay: z.number().int() }),
);

/**
 * The player's own new moves a day for those of `trained` they set one for
 * (R-238). For the snapshot, which has read what the player trains already;
 * not exported from the package index.
 */
export async function ownNewPerDay(
  db: Executor,
  playerId: string,
  trained: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const rows = numberRowsSchema.parse(
    await db
      .select({
        repertoireId: repertoireTrainingSettings.repertoireId,
        newPerDay: repertoireTrainingSettings.newPerDay,
      })
      .from(repertoireTrainingSettings)
      .where(eq(repertoireTrainingSettings.playerId, playerId)),
  );
  return new Map(
    rows
      .filter((r) => trained.has(r.repertoireId))
      .map((r) => [r.repertoireId, r.newPerDay]),
  );
}

/**
 * The player's own new moves a day by repertoire, for the repertoires they
 * train now (R-238); a repertoire without one takes the player's default.
 */
export async function repertoireNewPerDay(
  db: Executor,
  playerId: string,
): Promise<Map<string, number>> {
  return ownNewPerDay(db, playerId, await trainedIds(db, playerId));
}

/** Sets one repertoire's number, or deletes it for null (the default applies). */
async function writeNumber(
  tx: Executor,
  row: { playerId: string; repertoireId: string; now: Date },
  newPerDay: number | null,
): Promise<void> {
  const { playerId, repertoireId, now } = row;
  if (newPerDay === null) {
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
    .values({ playerId, repertoireId, newPerDay, updatedAt: now })
    .onConflictDoUpdate({
      target: [
        repertoireTrainingSettings.playerId,
        repertoireTrainingSettings.repertoireId,
      ],
      set: { newPerDay, updatedAt: now },
    });
}

/**
 * Stores the player's own numbers (R-238), already parsed with
 * repertoireNewPerDaySchema: a number is set, null deletes the row (the
 * default applies). Repertoires the player does not train are ignored.
 */
export async function setRepertoireNewPerDay(
  db: Executor,
  playerId: string,
  numbers: ReadonlyMap<string, number | null>,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const trained = await trainedIds(tx, playerId);
    for (const [repertoireId, newPerDay] of numbers) {
      if (!trained.has(repertoireId)) continue;
      await writeNumber(tx, { playerId, repertoireId, now }, newPerDay);
    }
  });
}

/** Stores the player's settings, already parsed with trainingSettingsSchema. */
export async function setTrainingSettings(
  db: Executor,
  playerId: string,
  settings: TrainingSettings,
  now: Date,
): Promise<void> {
  await db
    .update(accounts)
    .set({
      sessionSize: settings.sessionSize,
      newPerDay: settings.newPerDay,
      learnArrows: settings.learnArrows,
      updatedAt: now,
    })
    .where(eq(accounts.id, playerId));
}
