/**
 * The cover each side of a Player's traced games was last checked against
 * (#499), by chess `coverFingerprint`. Package-internal: the game sync
 * reads it to find the sides to check again, and saves it once it has.
 * Every statement is scoped to `playerId`, the session account.
 */
import {
  coverFingerprint,
  coverOf,
  SIDES,
  type Side,
  type TrainingRepertoire,
} from '@mychess/chess';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from './client';
import { gameTraceCovers } from './schema';

/** A fingerprint of the cover of each side. */
type SideFingerprints = Readonly<Record<Side, string>>;

/** The fingerprint of the cover `repertoires` give the games of each side. */
export function coverFingerprints(
  repertoires: readonly TrainingRepertoire[],
): SideFingerprints {
  const of = (side: Side) => coverFingerprint(coverOf(repertoires, side));
  return { white: of('white'), black: of('black') };
}

const storedRowsSchema = z.array(
  z.object({ side: z.enum(SIDES), fingerprint: z.string() }),
);

/** The fingerprints the player's traced games were last checked against, by side. */
export async function storedFingerprints(
  db: Executor,
  playerId: string,
): Promise<Map<Side, string>> {
  const rows = storedRowsSchema.parse(
    await db
      .select({
        side: gameTraceCovers.side,
        fingerprint: gameTraceCovers.fingerprint,
      })
      .from(gameTraceCovers)
      .where(eq(gameTraceCovers.playerAccountId, playerId)),
  );
  return new Map(rows.map((row) => [row.side, row.fingerprint]));
}

/** A side's cover fingerprint, checked against at `now`. */
interface CheckedCover {
  readonly side: Side;
  readonly fingerprint: string;
  readonly now: Date;
}

/** Records that the player's games of a side were checked against its cover. */
export async function saveFingerprint(
  tx: Tx,
  playerId: string,
  { side, fingerprint, now }: CheckedCover,
): Promise<void> {
  await tx
    .insert(gameTraceCovers)
    .values({ playerAccountId: playerId, side, fingerprint, updatedAt: now })
    .onConflictDoUpdate({
      target: [gameTraceCovers.playerAccountId, gameTraceCovers.side],
      set: { fingerprint, updatedAt: now },
    });
}
