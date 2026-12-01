/**
 * Variation learning as stored (R-269, R-270, R-271): the open variation by
 * repertoire, the variations started in a day, the writes learned moves make
 * inside `recordResults`'s transaction, and the completion an edit makes
 * inside `editRepertoire`'s. Chess decides which variation a learned move
 * opens (`variationOpenedBy`) and which open variations are complete
 * (`completedOpenVariations`, `isVariationComplete`); this module loads the
 * facts and writes. The day's variation allowance is enforced where a learn
 * session is planned (`learnOutlook`, reading chess's `variationStates`), not
 * here: a learned result opens its variation whatever the day's count. Every read for a player filters by that player.
 */
import {
  variationOpenedBy,
  variationOpeningKeys,
  variationOwnKeys,
  completedOpenVariations,
  isVariationComplete,
  type RepertoireGraph,
} from '@mychess/chess';
import { and, count, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from '../client';
import { variationLearning, reviews } from '../training-schema';

const openRowsSchema = z.array(
  z.object({ repertoireId: z.string(), variationId: z.string() }),
);

/** The player's open variation by repertoire id. */
export async function openVariations(
  db: Executor,
  playerId: string,
): Promise<Map<string, string>> {
  const rows = openRowsSchema.parse(
    await db
      .select({
        repertoireId: variationLearning.repertoireId,
        variationId: variationLearning.variationId,
      })
      .from(variationLearning)
      .where(
        and(
          eq(variationLearning.playerId, playerId),
          isNull(variationLearning.completedAt),
        ),
      ),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.variationId]));
}

const startedRowsSchema = z.array(
  z.object({ repertoireId: z.string(), n: z.number().int() }),
);

/** Variations the player started in [from, to), by repertoire (R-269). */
export async function variationsStartedBetween(
  db: Executor,
  playerId: string,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const rows = startedRowsSchema.parse(
    await db
      .select({ repertoireId: variationLearning.repertoireId, n: count() })
      .from(variationLearning)
      .where(
        and(
          eq(variationLearning.playerId, playerId),
          gte(variationLearning.startedAt, from),
          lt(variationLearning.startedAt, to),
        ),
      )
      .groupBy(variationLearning.repertoireId),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.n]));
}

const trackedRowsSchema = z.array(
  z.object({ playerId: z.string(), moveKey: z.string() }),
);

/**
 * Which of `keys` each of `playerIds` has a Review of (tracked, R-181), by
 * player; a player with none is absent.
 */
async function trackedBy(
  tx: Executor,
  playerIds: readonly string[],
  keys: readonly string[],
): Promise<Map<string, Set<string>>> {
  const tracked = new Map<string, Set<string>>();
  if (keys.length === 0 || playerIds.length === 0) return tracked;
  const rows = trackedRowsSchema.parse(
    await tx
      .select({ playerId: reviews.playerId, moveKey: reviews.moveKey })
      .from(reviews)
      .where(
        and(
          inArray(reviews.playerId, [...playerIds]),
          inArray(reviews.moveKey, [...keys]),
        ),
      ),
  );
  for (const { playerId, moveKey } of rows)
    tracked.set(playerId, (tracked.get(playerId) ?? new Set()).add(moveKey));
  return tracked;
}

/** Which of `keys` `playerId` has a Review of. */
const trackedOf = async (
  tx: Executor,
  playerId: string,
  keys: readonly string[],
): Promise<ReadonlySet<string>> =>
  (await trackedBy(tx, [playerId], keys)).get(playerId) ?? new Set();

/** Which open rows `closeOpen` completes: those of these players in these repertoires. */
interface OpenRows {
  readonly repertoireIds: readonly string[];
  readonly playerIds: readonly string[];
}

/** Completes, in one statement, the open rows `rows` names. */
const closeOpen = (tx: Executor, rows: OpenRows, now: Date) =>
  tx
    .update(variationLearning)
    .set({ completedAt: now })
    .where(
      and(
        inArray(variationLearning.repertoireId, [...rows.repertoireIds]),
        isNull(variationLearning.completedAt),
        inArray(variationLearning.playerId, [...rows.playerIds]),
      ),
    );

/** What one learned move tells variation learning. */
export interface VariationLearned {
  readonly playerId: string;
  readonly repertoireId: string;
  readonly graph: RepertoireGraph;
  /** The variation the result names; one not holding `moveKey` starts nothing. */
  readonly variationId: string;
  readonly moveKey: string;
  /** When the move was learned: a new row starts then. */
  readonly at: Date;
  readonly now: Date;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * After a learned move was recorded (its Review exists): writes what
 * `variationOpenedBy` decides, closing a complete open row first and then
 * opening the move's variation. Reviews are looked up for exactly the keys
 * `variationOpeningKeys` names. Run inside `recordResults`'s transaction.
 */
export async function noteVariationLearned(
  tx: Tx,
  learned: VariationLearned,
): Promise<void> {
  const { playerId, repertoireId, graph, variationId, moveKey, at, now } =
    learned;
  const open = await openVariations(tx, playerId);
  const tracked = await trackedOf(
    tx,
    playerId,
    variationOpeningKeys(graph, repertoireId, open, variationId),
  );
  const { start, close } = variationOpenedBy({
    graph,
    repertoireId,
    open,
    tracked,
    variationId,
    moveKey,
  });
  if (close !== null)
    await closeOpen(
      tx,
      { repertoireIds: [repertoireId], playerIds: [playerId] },
      now,
    );
  if (start !== null)
    await tx
      .insert(variationLearning)
      .values({ playerId, repertoireId, variationId: start, startedAt: at });
}

/** The own keys of the open variations whose graph `graphOf` knows, each once. */
const openOwnKeys = (
  open: ReadonlyMap<string, string>,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
): string[] => [
  ...new Set(
    [...open].flatMap(([repertoireId, variationId]) => {
      const graph = graphOf(repertoireId);
      return graph === undefined ? [] : variationOwnKeys(graph, variationId);
    }),
  ),
];

/**
 * After a batch recorded learned moves: completes, in one statement, every
 * open row of `playerId`, in any repertoire, whose variation now has no
 * untracked own move (`completedOpenVariations`, R-270, R-271). Tracking is
 * the player's, so a learn pass of one repertoire can complete another's
 * open variation; left open, a later edit adding moves to it would read it
 * in progress again without a start. Reviews are looked up for the open
 * variations' own keys only (a player has at most one open row per
 * repertoire). Run inside `recordResults`'s transaction.
 */
export async function completeLearnedVariations(
  tx: Tx,
  playerId: string,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
  now: Date,
): Promise<void> {
  const open = await openVariations(tx, playerId);
  if (open.size === 0) return;
  const tracked = await trackedOf(tx, playerId, openOwnKeys(open, graphOf));
  const done = completedOpenVariations(open, graphOf, tracked);
  if (done.length > 0)
    await closeOpen(tx, { repertoireIds: done, playerIds: [playerId] }, now);
}

const openOfRepertoireSchema = z.array(
  z.object({ playerId: z.string(), variationId: z.string() }),
);

/** The own keys of `variationIds`, each once. */
const ownKeysOf = (
  graph: RepertoireGraph,
  variationIds: Iterable<string>,
): string[] => [
  ...new Set([...variationIds].flatMap((id) => variationOwnKeys(graph, id))),
];

/**
 * After an edit of repertoire `repertoireId` was written (`graph` is the
 * graph as saved): completes, in one statement, every player's open row
 * whose variation has no untracked own move left for that player (R-271), so
 * a later edit adding moves does not reopen it. A deleted variation's rows
 * went by cascade. Run inside `editRepertoire`'s transaction.
 */
export async function completeEmptiedVariations(
  tx: Executor,
  repertoireId: string,
  graph: RepertoireGraph,
  now: Date,
): Promise<void> {
  const open = openOfRepertoireSchema.parse(
    await tx
      .select({
        playerId: variationLearning.playerId,
        variationId: variationLearning.variationId,
      })
      .from(variationLearning)
      .where(
        and(
          eq(variationLearning.repertoireId, repertoireId),
          isNull(variationLearning.completedAt),
        ),
      ),
  );
  if (open.length === 0) return;
  const tracked = await trackedBy(
    tx,
    open.map((row) => row.playerId),
    ownKeysOf(graph, new Set(open.map((row) => row.variationId))),
  );
  const emptied = open
    .filter(({ playerId, variationId }) =>
      isVariationComplete(graph, variationId, tracked.get(playerId) ?? NONE),
    )
    .map((row) => row.playerId);
  if (emptied.length > 0)
    await closeOpen(
      tx,
      { repertoireIds: [repertoireId], playerIds: emptied },
      now,
    );
}
