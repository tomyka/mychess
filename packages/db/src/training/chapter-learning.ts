/**
 * Chapter learning as stored (R-269, R-270, R-271): the open chapter by
 * repertoire, the chapters started in a day, the writes learned moves make
 * inside `recordResults`'s transaction, and the completion an edit makes
 * inside `editRepertoire`'s. Chess decides which chapter a learned move
 * opens (`chapterOpenedBy`) and which open chapters are complete
 * (`completedOpenChapters`, `isChapterComplete`); this module loads the
 * facts and writes. The day's chapter allowance is enforced where a learn
 * session is planned (`learnOutlook`, reading chess's `chapterStates`), not
 * here: a learned result opens its chapter whatever the day's count. Every read for a player filters by that player.
 */
import {
  chapterOpenedBy,
  chapterOpeningKeys,
  chapterOwnKeys,
  completedOpenChapters,
  isChapterComplete,
  type RepertoireGraph,
} from '@mychess/chess';
import { and, count, eq, gte, inArray, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from '../client';
import { chapterLearning, reviews } from '../training-schema';

const openRowsSchema = z.array(
  z.object({ repertoireId: z.string(), chapterId: z.string() }),
);

/** The player's open chapter by repertoire id. */
export async function openChapters(
  db: Executor,
  playerId: string,
): Promise<Map<string, string>> {
  const rows = openRowsSchema.parse(
    await db
      .select({
        repertoireId: chapterLearning.repertoireId,
        chapterId: chapterLearning.chapterId,
      })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          isNull(chapterLearning.completedAt),
        ),
      ),
  );
  return new Map(rows.map((r) => [r.repertoireId, r.chapterId]));
}

const startedRowsSchema = z.array(
  z.object({ repertoireId: z.string(), n: z.number().int() }),
);

/** Chapters the player started in [from, to), by repertoire (R-269). */
export async function chaptersStartedBetween(
  db: Executor,
  playerId: string,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const rows = startedRowsSchema.parse(
    await db
      .select({ repertoireId: chapterLearning.repertoireId, n: count() })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.playerId, playerId),
          gte(chapterLearning.startedAt, from),
          lt(chapterLearning.startedAt, to),
        ),
      )
      .groupBy(chapterLearning.repertoireId),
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
    .update(chapterLearning)
    .set({ completedAt: now })
    .where(
      and(
        inArray(chapterLearning.repertoireId, [...rows.repertoireIds]),
        isNull(chapterLearning.completedAt),
        inArray(chapterLearning.playerId, [...rows.playerIds]),
      ),
    );

/** What one learned move tells chapter learning. */
export interface ChapterLearned {
  readonly playerId: string;
  readonly repertoireId: string;
  readonly graph: RepertoireGraph;
  /** The chapter the result names; one not holding `moveKey` starts nothing. */
  readonly chapterId: string;
  readonly moveKey: string;
  /** When the move was learned: a new row starts then. */
  readonly at: Date;
  readonly now: Date;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * After a learned move was recorded (its Review exists): writes what
 * `chapterOpenedBy` decides, closing a complete open row first and then
 * opening the move's chapter. Reviews are looked up for exactly the keys
 * `chapterOpeningKeys` names. Run inside `recordResults`'s transaction.
 */
export async function noteChapterLearned(
  tx: Tx,
  learned: ChapterLearned,
): Promise<void> {
  const { playerId, repertoireId, graph, chapterId, moveKey, at, now } =
    learned;
  const open = await openChapters(tx, playerId);
  const tracked = await trackedOf(
    tx,
    playerId,
    chapterOpeningKeys(graph, repertoireId, open, chapterId),
  );
  const { start, close } = chapterOpenedBy({
    graph,
    repertoireId,
    open,
    tracked,
    chapterId,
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
      .insert(chapterLearning)
      .values({ playerId, repertoireId, chapterId: start, startedAt: at });
}

/** The own keys of the open chapters whose graph `graphOf` knows, each once. */
const openOwnKeys = (
  open: ReadonlyMap<string, string>,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
): string[] => [
  ...new Set(
    [...open].flatMap(([repertoireId, chapterId]) => {
      const graph = graphOf(repertoireId);
      return graph === undefined ? [] : chapterOwnKeys(graph, chapterId);
    }),
  ),
];

/**
 * After a batch recorded learned moves: completes, in one statement, every
 * open row of `playerId`, in any repertoire, whose chapter now has no
 * untracked own move (`completedOpenChapters`, R-270, R-271). Tracking is
 * the player's, so a learn pass of one repertoire can complete another's
 * open chapter; left open, a later edit adding moves to it would read it
 * in progress again without a start. Reviews are looked up for the open
 * chapters' own keys only (a player has at most one open row per
 * repertoire). Run inside `recordResults`'s transaction.
 */
export async function completeLearnedChapters(
  tx: Tx,
  playerId: string,
  graphOf: (repertoireId: string) => RepertoireGraph | undefined,
  now: Date,
): Promise<void> {
  const open = await openChapters(tx, playerId);
  if (open.size === 0) return;
  const tracked = await trackedOf(tx, playerId, openOwnKeys(open, graphOf));
  const done = completedOpenChapters(open, graphOf, tracked);
  if (done.length > 0)
    await closeOpen(tx, { repertoireIds: done, playerIds: [playerId] }, now);
}

const openOfRepertoireSchema = z.array(
  z.object({ playerId: z.string(), chapterId: z.string() }),
);

/** The own keys of `chapterIds`, each once. */
const ownKeysOf = (
  graph: RepertoireGraph,
  chapterIds: Iterable<string>,
): string[] => [
  ...new Set([...chapterIds].flatMap((id) => chapterOwnKeys(graph, id))),
];

/**
 * After an edit of repertoire `repertoireId` was written (`graph` is the
 * graph as saved): completes, in one statement, every player's open row
 * whose chapter has no untracked own move left for that player (R-271), so
 * a later edit adding moves does not reopen it. A deleted chapter's rows
 * went by cascade. Run inside `editRepertoire`'s transaction.
 */
export async function completeEmptiedChapters(
  tx: Executor,
  repertoireId: string,
  graph: RepertoireGraph,
  now: Date,
): Promise<void> {
  const open = openOfRepertoireSchema.parse(
    await tx
      .select({
        playerId: chapterLearning.playerId,
        chapterId: chapterLearning.chapterId,
      })
      .from(chapterLearning)
      .where(
        and(
          eq(chapterLearning.repertoireId, repertoireId),
          isNull(chapterLearning.completedAt),
        ),
      ),
  );
  if (open.length === 0) return;
  const tracked = await trackedBy(
    tx,
    open.map((row) => row.playerId),
    ownKeysOf(graph, new Set(open.map((row) => row.chapterId))),
  );
  const emptied = open
    .filter(({ playerId, chapterId }) =>
      isChapterComplete(graph, chapterId, tracked.get(playerId) ?? NONE),
    )
    .map((row) => row.playerId);
  if (emptied.length > 0)
    await closeOpen(
      tx,
      { repertoireIds: [repertoireId], playerIds: emptied },
      now,
    );
}
